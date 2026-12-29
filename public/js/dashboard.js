'use strict';

(function () {
  /* ============================================================
     Constants
     ============================================================ */

  const HISTORY_KEY = 'clinex_history_v1';
  const EXAM_STATE_KEY = 'clinex_exam_v1';
  const MAX_RECENT = 15;
  const DAY_MS = 86400000;

  /* ============================================================
     Storage
     ============================================================ */

  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      console.warn('[Dashboard] Failed to load history:', err.message);
      return [];
    }
  }

  function saveHistory(history) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch (err) {
      console.warn('[Dashboard] Failed to save history:', err.message);
    }
  }

  function loadExamState() {
    try {
      const raw = localStorage.getItem(EXAM_STATE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      return null;
    }
  }

  /* ============================================================
     Formatting
     ============================================================ */

  function formatDuration(ms) {
    if (!ms || ms <= 0) return '0m';
    const totalMin = Math.round(ms / 60000);
    if (totalMin < 60) return `${totalMin}m`;
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  }

  function formatDate(ts) {
    const d = new Date(ts);
    return d.toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  }

  function relativeDate(ts) {
    const diff = Date.now() - ts;
    if (diff < 60000) return 'Just now';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < DAY_MS) return `${Math.floor(diff / 3600000)}h ago`;
    if (diff < 7 * DAY_MS) return `${Math.floor(diff / DAY_MS)}d ago`;
    return formatDate(ts);
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str == null ? '' : String(str);
    return div.innerHTML;
  }

  function slugify(str) {
    return String(str || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  /* ============================================================
     Stats calculation
     ============================================================ */

  function calculateStats(history) {
    const totalExams = history.length;
    const totalStations = history.reduce((sum, e) => sum + (e.stationCount || 0), 0);
    const totalTime = history.reduce((sum, e) => sum + (e.durationMs || 0), 0);
    const streak = calculateStreak(history);

    const gradedExams = history.filter((e) => typeof e.overallScore === 'number');
    const avgScore = gradedExams.length
      ? Math.round(gradedExams.reduce((sum, e) => sum + e.overallScore, 0) / gradedExams.length)
      : null;

    return {
      totalExams,
      totalStations,
      totalTime,
      streak,
      avgScore,
      gradedCount: gradedExams.length
    };
  }

  function calculateStreak(history) {
    if (!history.length) return { current: 0, longest: 0 };

    const days = new Set();
    history.forEach((e) => {
      if (!e.completedAt) return;
      const d = new Date(e.completedAt);
      days.add(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`);
    });

    if (!days.size) return { current: 0, longest: 0 };

    const dayStarts = Array.from(days)
      .map((key) => {
        const [y, m, d] = key.split('-').map(Number);
        return new Date(y, m, d).getTime();
      })
      .sort((a, b) => b - a);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayMs = today.getTime();

    let current = 0;
    const mostRecentDiff = Math.floor((todayMs - dayStarts[0]) / DAY_MS);
    if (mostRecentDiff <= 1) {
      current = 1;
      for (let i = 1; i < dayStarts.length; i++) {
        const diff = Math.floor((dayStarts[i - 1] - dayStarts[i]) / DAY_MS);
        if (diff === 1) current += 1;
        else break;
      }
    }

    let longest = 0;
    let run = 1;
    for (let i = 1; i < dayStarts.length; i++) {
      const diff = Math.floor((dayStarts[i - 1] - dayStarts[i]) / DAY_MS);
      if (diff === 1) run += 1;
      else {
        longest = Math.max(longest, run);
        run = 1;
      }
    }
    longest = Math.max(longest, run);

    return { current, longest };
  }

  function calculateSpecialtyBreakdown(history) {
    const map = new Map();
    history.forEach((e) => {
      const sp = e.specialty || 'Unknown';
      if (!map.has(sp)) {
        map.set(sp, { specialty: sp, exams: 0, stations: 0, totalMs: 0, scores: [], timeline: [] });
      }
      const entry = map.get(sp);
      entry.exams += 1;
      entry.stations += e.stationCount || 0;
      entry.totalMs += e.durationMs || 0;
      if (typeof e.overallScore === 'number') {
        entry.scores.push(e.overallScore);
        entry.timeline.push({ score: e.overallScore, at: e.completedAt || 0 });
      }
    });
    return Array.from(map.values())
      .map((e) => {
        const chronoScores = e.timeline
          .slice()
          .sort((a, b) => (a.at || 0) - (b.at || 0))
          .map((t) => t.score);
        return {
          specialty: e.specialty,
          exams: e.exams,
          stations: e.stations,
          totalMs: e.totalMs,
          avgScore: e.scores.length
            ? Math.round(e.scores.reduce((s, v) => s + v, 0) / e.scores.length)
            : null,
          scoreTimeline: chronoScores
        };
      })
      .sort((a, b) => b.exams - a.exams);
  }

  /* ============================================================
     Render — stats
     ============================================================ */

  function renderStats(stats) {
    const examsEl = document.getElementById('statExams');
    const stationsEl = document.getElementById('statStations');
    const timeEl = document.getElementById('statTime');
    const streakEl = document.getElementById('statStreak');

    if (examsEl) examsEl.textContent = String(stats.totalExams);
    if (stationsEl) stationsEl.textContent = String(stats.totalStations);
    if (timeEl) timeEl.textContent = formatDuration(stats.totalTime);
    if (streakEl) streakEl.textContent = String(stats.streak.current);

    const avgCard = document.getElementById('avgScoreCard');
    const avgEl = document.getElementById('statAvgScore');
    if (avgCard && avgEl) {
      if (stats.avgScore != null) {
        avgEl.textContent = `${stats.avgScore}%`;
        avgCard.hidden = false;
      } else {
        avgCard.hidden = true;
      }
    }
  }

  /* ============================================================
     Render — recent exams
     ============================================================ */

  function renderRecentExams(history) {
    const list = document.getElementById('historyList');
    if (!list) return;
    list.innerHTML = '';

    const recent = history.slice(0, MAX_RECENT);

    recent.forEach((exam) => {
      const li = document.createElement('li');
      li.className = 'history-item';

      const details = document.createElement('details');
      details.className = 'history-details';

      const summary = document.createElement('summary');

      const summaryMain = document.createElement('div');
      summaryMain.className = 'history-summary-main';
      const specialtyEl = document.createElement('span');
      specialtyEl.className = 'history-specialty';
      specialtyEl.textContent = exam.specialty || 'Unknown specialty';
      const metaEl = document.createElement('span');
      metaEl.className = 'history-meta';
      const stationCount = exam.stationCount || (exam.stations ? exam.stations.length : 0);
      metaEl.textContent = `${stationCount} station${stationCount === 1 ? '' : 's'} · ${formatDuration(exam.durationMs || 0)}`;
      summaryMain.appendChild(specialtyEl);
      summaryMain.appendChild(metaEl);

      const summaryRight = document.createElement('div');
      summaryRight.className = 'history-summary-right';

      if (typeof exam.overallScore === 'number') {
        const badge = document.createElement('span');
        badge.className = `history-score-badge grade-${slugify(exam.overallGrade || 'unknown')}`;
        badge.textContent = `${exam.overallScore}%`;
        summaryRight.appendChild(badge);
      }

      const dateEl = document.createElement('span');
      dateEl.className = 'history-date';
      dateEl.textContent = relativeDate(exam.completedAt || Date.now());
      summaryRight.appendChild(dateEl);

    // Phase 14.18 — "Practice again" CTA
    if (exam.specialty) {
      const practiceBtn = document.createElement('a');
      practiceBtn.className = 'history-practice-btn';
      practiceBtn.href = '/exam?specialty=' + encodeURIComponent(exam.specialty);
      practiceBtn.title = 'Practice ' + exam.specialty + ' again';
      practiceBtn.setAttribute('aria-label', 'Practice ' + exam.specialty + ' again');
      practiceBtn.addEventListener('click', function (e) {
        e.stopPropagation();
      });
      practiceBtn.innerHTML =
        '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/>' +
          '<polyline points="21 3 21 8 16 8"/>' +
        '</svg>' +
        '<span class="practice-label">Practice again</span>';
      summaryRight.appendChild(practiceBtn);
    }

      summary.appendChild(summaryMain);
      summary.appendChild(summaryRight);
      details.appendChild(summary);

      const body = document.createElement('div');
      body.className = 'history-body';

      (exam.stations || []).forEach((station, idx) => {
        const stationEl = document.createElement('div');
        stationEl.className = 'history-station';

        const header = document.createElement('div');
        header.className = 'history-station-header';

        const titleEl = document.createElement('span');
        titleEl.className = 'history-station-title';
        titleEl.textContent = `${idx + 1}. ${station.title || 'Untitled station'}`;

        const assessment = exam.assessments && exam.assessments[station.uid];
        if (assessment && typeof assessment.score === 'number') {
          const scoreBadge = document.createElement('span');
          scoreBadge.className = `history-station-score grade-${slugify(assessment.grade || 'unknown')}`;
          scoreBadge.textContent = `${assessment.score}%`;
          titleEl.appendChild(scoreBadge);
        }

        const answer = (station.answer || '').trim();
        const wordCount = answer ? answer.split(/\s+/).filter(Boolean).length : 0;

        const metaInfoEl = document.createElement('span');
        metaInfoEl.className = 'history-station-meta';
        metaInfoEl.textContent = `${station.difficulty || 'Moderate'} · ${wordCount ? `${wordCount} word${wordCount === 1 ? '' : 's'}` : 'no notes'}`;

        header.appendChild(titleEl);
        header.appendChild(metaInfoEl);

        const answerEl = document.createElement('div');
        answerEl.className = 'history-station-answer' + (answer ? '' : ' is-empty');
        answerEl.textContent = answer || 'No notes recorded for this station.';

        stationEl.appendChild(header);
        stationEl.appendChild(answerEl);
        body.appendChild(stationEl);
      });

      details.appendChild(body);
      li.appendChild(details);
      list.appendChild(li);
    });
  }

  /* ============================================================
     Render — specialty breakdown
     ============================================================ */

  function renderSpecialtyBreakdown(breakdown) {
    const list = document.getElementById('specialtyBreakdown');
    if (!list) return;
    list.innerHTML = '';

    if (!breakdown.length) {
      const empty = document.createElement('li');
      empty.className = 'specialty-row';
      empty.textContent = 'No specialties recorded yet.';
      list.appendChild(empty);
      return;
    }

    const maxExams = Math.max.apply(null, breakdown.map((b) => b.exams).concat(1));

    breakdown.forEach((item) => {
      const li = document.createElement('li');
      li.className = 'specialty-row';

      const main = document.createElement('div');
      main.className = 'specialty-row-main';

      const name = document.createElement('span');
      name.className = 'specialty-row-name';
      name.textContent = item.specialty;

      const middle = document.createElement('span');
      middle.className = 'specialty-row-middle';

      if (item.scoreTimeline && item.scoreTimeline.length >= 2) {
        const spark = document.createElement('span');
        spark.className = 'specialty-row-spark';
        spark.title = 'Score trend: ' + item.scoreTimeline.join(' \u2192 ') + '%';
        spark.setAttribute('role', 'img');
        spark.setAttribute('aria-label', 'Score trend: ' + item.scoreTimeline.join(' to ') + ' percent');
        spark.innerHTML = buildSparkline(item.scoreTimeline);
        middle.appendChild(spark);
      }

      if (item.avgScore != null) {
        const avg = document.createElement('span');
        avg.className = 'specialty-row-avg';
        avg.textContent = 'avg ' + item.avgScore + '%';
        middle.appendChild(avg);
      }

      const count = document.createElement('span');
      count.className = 'specialty-row-count';
      count.textContent = item.exams + ' exam' + (item.exams === 1 ? '' : 's');

      main.appendChild(name);
      if (middle.childNodes.length) main.appendChild(middle);
      main.appendChild(count);

      const bar = document.createElement('div');
      bar.className = 'specialty-row-bar';
      const fill = document.createElement('div');
      fill.className = 'specialty-row-bar-fill';
      fill.style.width = ((item.exams / maxExams) * 100) + '%';
      bar.appendChild(fill);

      const stats = document.createElement('div');
      stats.className = 'specialty-row-stats';
      const stationsEl = document.createElement('span');
      stationsEl.textContent = item.stations + ' station' + (item.stations === 1 ? '' : 's');
      const timeEl = document.createElement('span');
      timeEl.textContent = formatDuration(item.totalMs);
      stats.appendChild(stationsEl);
      stats.appendChild(timeEl);

      li.appendChild(main);
      li.appendChild(bar);
      li.appendChild(stats);
      list.appendChild(li);
    });
  }

  /* ============================================================
     Render — resume banner
     ============================================================ */

  function renderResumeBanner() {
    const banner = document.getElementById('resumeBanner');
    const textEl = document.getElementById('resumeText');
    if (!banner || !textEl) return;

    const state = loadExamState();
    if (!state) return;

    const isInProgress =
      state.status === 'running' ||
      state.status === 'paused' ||
      (state.stations && state.stations.length > 0 && state.status !== 'completed');

    if (!isInProgress) return;
    if (!state.stations || !state.stations.length) return;

    const stationNum = (state.currentIndex || 0) + 1;
    const total = state.stations.length;
    const pausedLabel = state.pausedAt ? ' (paused)' : '';

    textEl.textContent = `${state.specialty || 'Exam'} · Station ${stationNum} of ${total}${pausedLabel}`;
    banner.hidden = false;
  }

  /* ============================================================
     Entry points
     ============================================================ */

  function renderEmpty() {
    const emptyEl = document.getElementById('emptyState');
    const contentEl = document.getElementById('dashboardContent');
    if (emptyEl) emptyEl.hidden = false;
    if (contentEl) contentEl.hidden = true;
  }

  function renderContent(history) {
    const emptyEl = document.getElementById('emptyState');
    const contentEl = document.getElementById('dashboardContent');
    if (emptyEl) emptyEl.hidden = true;
    if (contentEl) contentEl.hidden = false;

    const stats = calculateStats(history);
    renderStats(stats);
    renderRecentExams(history);
    renderSpecialtyBreakdown(calculateSpecialtyBreakdown(history));
  }

  /* ============================================================
     Clear history
     ============================================================ */

  function bindClearHistory(history) {
    const btn = document.getElementById('clearHistoryBtn');
    const modal = document.getElementById('clearModal');
    const confirmBtn = document.getElementById('confirmClearBtn');
    const countEl = document.getElementById('clearCount');
    if (!btn || !modal || !confirmBtn) return;

    btn.addEventListener('click', () => {
      if (countEl) countEl.textContent = String(history.length);
      modal.hidden = false;
    });

    confirmBtn.addEventListener('click', () => {
      saveHistory([]);
      modal.hidden = true;
      renderEmpty();
    });

    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-modal-close="clearModal"]')) {
        modal.hidden = true;
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.hidden) {
        modal.hidden = true;
      }
    });
  }

  /* ============================================================
     Site chrome
     ============================================================ */

  /* ============================================================
     Phase 15 — Backend health indicator
     ============================================================ */

  function injectHealthPill() {
    if (document.getElementById('dashboardHealth')) return;
    const hero = document.querySelector('.dashboard-hero .container');
    if (!hero) return;
    const subtitle = hero.querySelector('.dashboard-subtitle');
    if (!subtitle) return;

    const pill = document.createElement('div');
    pill.className = 'dashboard-health';
    pill.id = 'dashboardHealth';
    pill.innerHTML =
      '<span class="dashboard-health-dot" aria-hidden="true"></span>' +
      '<span class="dashboard-health-text">Checking backend…</span>';
    subtitle.parentNode.insertBefore(pill, subtitle.nextSibling);
  }

  async function checkBackendHealth() {
    const el = document.getElementById('dashboardHealth');
    if (!el) return;
    const text = el.querySelector('.dashboard-health-text');

    try {
      const response = await fetch('/api/health', { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error('HTTP ' + response.status);

      const body = await response.json();
      const db = body.data && body.data.database;
      const isConnected = db && (db.readyState === 1 || db.connected === true);

      el.classList.remove('is-ok', 'is-warn', 'is-error');
      if (isConnected) {
        el.classList.add('is-ok');
        if (text) text.textContent = 'Cloud connected';
      } else {
        el.classList.add('is-warn');
        if (text) text.textContent = 'Cloud: DB offline';
      }
    } catch (err) {
      el.classList.remove('is-ok', 'is-warn');
      el.classList.add('is-error');
      if (text) text.textContent = 'Backend unreachable';
    }
  }
  function bindSiteChrome() {
    const yearEl = document.getElementById('year');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

    const navToggle = document.querySelector('.nav-toggle');
    const navMenu = document.getElementById('nav-menu');
    if (navToggle && navMenu) {
      navToggle.addEventListener('click', () => {
        const open = navMenu.classList.toggle('is-open');
        navToggle.setAttribute('aria-expanded', String(open));
      });
    }
  }

  /* ============================================================
     Init
     ============================================================ */

  function init() {
    bindSiteChrome();
    injectHealthPill();
    checkBackendHealth();
    renderResumeBanner();

    const history = loadHistory();

    if (!history.length) {
      renderEmpty();
    } else {
      renderContent(history);
      bindClearHistory(history);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  /* ============================================================
     Phase 14.17 — Score trend sparkline
     Renders a tiny SVG line chart from an array of scores (0-100).
     Color reflects overall trend: green (up), red (down), gold (flat).
     ============================================================ */

  function buildSparkline(scores) {
    if (!scores || scores.length < 2) return '';

    var width = 64;
    var height = 20;
    var padding = 3;
    var innerW = width - padding * 2;
    var innerH = height - padding * 2;
    var n = scores.length;

    var points = scores.map(function (score, i) {
      var x = padding + (n === 1 ? innerW / 2 : (i / (n - 1)) * innerW);
      var normalized = Math.max(0, Math.min(100, score)) / 100;
      var y = padding + innerH * (1 - normalized);
      return x.toFixed(1) + ',' + y.toFixed(1);
    });

    var pointsStr = points.join(' ');

    // Trend: compare first to last score
    var first = scores[0];
    var last = scores[scores.length - 1];
    var diff = last - first;
    var trendClass = 'is-flat';
    if (diff > 5) trendClass = 'is-up';
    else if (diff < -5) trendClass = 'is-down';

    // Last point coordinates for the endpoint dot
    var lastXY = points[points.length - 1].split(',');
    var lastX = lastXY[0];
    var lastY = lastXY[1];

    return (
      '<svg class="sparkline ' + trendClass + '" viewBox="0 0 ' + width + ' ' + height + '" preserveAspectRatio="none" aria-hidden="true">' +
        '<polyline class="sparkline-line" points="' + pointsStr + '" fill="none" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<circle class="sparkline-dot" cx="' + lastX + '" cy="' + lastY + '" r="1.5"/>' +
      '</svg>'
    );
  }
})();



