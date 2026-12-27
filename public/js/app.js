'use strict';

(function () {
  /* ---------- Footer year ---------- */
  const yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  /* ---------- Mobile nav toggle ---------- */
  const navToggle = document.querySelector('.nav-toggle');
  const navMenu = document.getElementById('nav-menu');
  if (navToggle && navMenu) {
    navToggle.addEventListener('click', () => {
      const open = navMenu.classList.toggle('is-open');
      navToggle.setAttribute('aria-expanded', String(open));
    });
    navMenu.addEventListener('click', (e) => {
      if (e.target.tagName === 'A' && navMenu.classList.contains('is-open')) {
        navMenu.classList.remove('is-open');
        navToggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  /* ---------- Reveal on scroll ---------- */
  const reveals = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && reveals.length) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );
    reveals.forEach((el) => io.observe(el));
  } else {
    reveals.forEach((el) => el.classList.add('is-visible'));
  }

  /* ---------- Animated stat counters ---------- */
  const counters = document.querySelectorAll('.stat-num[data-count]');
  if ('IntersectionObserver' in window && counters.length) {
    const animateCounter = (el) => {
      const target = parseInt(el.dataset.count, 10) || 0;
      const suffix = el.dataset.suffix || '';
      const duration = 1400;
      const start = performance.now();
      const tick = (now) => {
        const progress = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        el.textContent = Math.round(target * eased) + suffix;
        if (progress < 1) requestAnimationFrame(tick);
      else el.dataset.animated = '1';
      };
      requestAnimationFrame(tick);
    };

    const co = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            animateCounter(entry.target);
            co.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.5 }
    );
    counters.forEach((el) => co.observe(el));
  }

  /* ---------- FAQ: close others when one opens ---------- */
  const faqItems = document.querySelectorAll('.faq-item');
  faqItems.forEach((item) => {
    item.addEventListener('toggle', () => {
      if (!item.open) return;
      faqItems.forEach((other) => {
        if (other !== item && other.open) other.open = false;
      });
    });
  });

  /* ---------- Health check ---------- */
  const statusPill = document.getElementById('api-status');
  const statusText = statusPill ? statusPill.querySelector('.status-text') : null;

  async function checkHealth() {
    if (!statusPill || !statusText) return;

    try {
      const response = await fetch('/api/health', {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const body = await response.json();
      const data = body.data || body;

      statusPill.classList.remove('is-offline');
      statusPill.classList.add('is-online');

      const db = data.database || {};
      const dbLabel = db.connected ? 'DB connected' : 'DB offline';
      statusText.textContent = `Backend online — ${data.app} v${data.version} (${data.env}) · ${dbLabel}`;
    } catch (err) {
      statusPill.classList.remove('is-online');
      statusPill.classList.add('is-offline');
      statusText.textContent = navigator.onLine
        ? 'Backend unreachable — check the server terminal.'
        : 'You are offline.';
    }
  }

  checkHealth();

  window.addEventListener('online', checkHealth);
  window.addEventListener('offline', () => {
    if (!statusPill || !statusText) return;
    statusPill.classList.remove('is-online');
    statusPill.classList.add('is-offline');
    statusText.textContent = 'You are offline.';
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkHealth();
  });

  /* ============================================================
     Phase 14.8 — Animated station preview in hero
     ============================================================ */

  function initHeroPreview() {
    const timerEl = document.getElementById('previewTimer');
    const tasksEl = document.getElementById('previewTasks');

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // ---- Timer ----
    if (timerEl) {
      if (prefersReducedMotion) {
        timerEl.textContent = '08:42';
      } else {
        let total = 8 * 60 + 42; // 08:42 = 522s
        const resetTo = 8 * 60 + 42;
        const floor = 8 * 60; // reset when it drops below 08:00
        const fmt = (s) => {
          const m = Math.floor(s / 60);
          const sec = s % 60;
          return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
        };
        timerEl.textContent = fmt(total);
        setInterval(() => {
          total -= 1;
          if (total < floor) total = resetTo;
          timerEl.textContent = fmt(total);
        }, 1000);
      }
    }

    // ---- Task check-off cycle ----
    if (tasksEl) {
      const tasks = tasksEl.querySelectorAll('.preview-task');
      if (tasks.length) {
        if (prefersReducedMotion) {
          // Static state: 2 of 3 checked
          tasks.forEach((t, i) => t.classList.toggle('is-done', i < 2));
        } else {
          let done = 0;
          const cycle = () => {
            tasks.forEach((t, i) => t.classList.toggle('is-done', i < done));
            done += 1;
            // Pause for 2 extra ticks after all tasks are done before resetting
            if (done > tasks.length + 2) done = 0;
          };
          cycle(); // apply initial state immediately
          setInterval(cycle, 1800);
        }
      }
    }
  }

  initHeroPreview();

  /* ============================================================
     Phase 14.9 — "Try a Live Demo" button + modal
     Generates a real OSCE station via Gemini and shows it in a modal.
     ============================================================ */

  function initLiveDemo() {
    const btn = document.getElementById('liveDemoBtn');
    const modal = document.getElementById('demoModal');
    if (!btn || !modal) return;

    const titleEl = modal.querySelector('.demo-title');
    const bodyEl = modal.querySelector('.demo-body');
    const startFullBtn = document.getElementById('demoStartFullBtn');

    const DEMO_SPECIALTIES = [
      'General Medicine',
      'Cardiology',
      'Emergency Medicine',
      'Paediatrics',
      'Psychiatry'
    ];

    let inFlight = false;

    function escapeHtml(s) {
      const div = document.createElement('div');
      div.textContent = s == null ? '' : String(s);
      return div.innerHTML;
    }

    function pickSpecialty() {
      return DEMO_SPECIALTIES[Math.floor(Math.random() * DEMO_SPECIALTIES.length)];
    }

    function openModal() {
      modal.hidden = false;
      const closeBtn = modal.querySelector('.demo-close');
      if (closeBtn) closeBtn.focus();
    }

    function closeModal() {
      modal.hidden = true;
      btn.focus();
    }

    function renderLoading(specialty) {
      if (titleEl) titleEl.textContent = `Generating a ${specialty} station…`;
      if (bodyEl) {
        bodyEl.innerHTML =
          '<div class="demo-loading">' +
            '<div class="demo-loading-spinner" aria-hidden="true"></div>' +
            '<p>Asking Gemini for a real OSCE station…</p>' +
          '</div>';
      }
    }

    function renderStation(station, specialty) {
      if (titleEl) titleEl.textContent = station.title || 'Station preview';

      const patientRows = Object.entries(station.patient || {})
        .map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`)
        .join('');
      const vitalsRows = Object.entries(station.vitals || {})
        .map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`)
        .join('');
      const tasksList = (station.tasks || [])
        .map((t) => `<li>${escapeHtml(t)}</li>`)
        .join('');

      if (bodyEl) {
        bodyEl.innerHTML =
          '<div class="demo-station">' +
            '<div class="demo-station-meta">' +
              `<span class="demo-station-tag">${escapeHtml(specialty)}</span>` +
              `<span class="demo-station-tag demo-station-tag-diff">${escapeHtml(station.difficulty || 'Moderate')}</span>` +
            '</div>' +
            `<p class="demo-station-scenario">${escapeHtml(station.scenario || '')}</p>` +
            '<div class="demo-station-grid">' +
              `<div><h4>Patient</h4><dl class="demo-station-dl">${patientRows}</dl></div>` +
              `<div><h4>Vital signs</h4><dl class="demo-station-dl">${vitalsRows}</dl></div>` +
            '</div>' +
            '<div class="demo-station-tasks">' +
              `<h4>Tasks</h4><ol>${tasksList}</ol>` +
            '</div>' +
          '</div>';
      }

      // Update "Start a full exam" CTA with the specialty preselected
      if (startFullBtn) {
        startFullBtn.href = '/exam?specialty=' + encodeURIComponent(specialty);
      }
    }

    function renderError(msg) {
      if (titleEl) titleEl.textContent = 'Demo unavailable';
      if (bodyEl) {
        bodyEl.innerHTML =
          '<div class="demo-error">' +
            `<p>Could not generate a station: ${escapeHtml(msg)}</p>` +
            '<button type="button" class="btn btn-primary" id="demoRetryBtn">Try again</button>' +
          '</div>';
        const retryBtn = document.getElementById('demoRetryBtn');
        if (retryBtn) retryBtn.addEventListener('click', loadDemo);
      }
    }

    async function loadDemo() {
      if (inFlight) return;
      inFlight = true;

      const specialty = pickSpecialty();
      renderLoading(specialty);

      try {
        const res = await fetch('/api/exams/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ specialty, count: 1, difficulty: 'Moderate' })
        });

        if (!res.ok) {
          let detail = '';
          try {
            const e = await res.json();
            detail = e && e.message ? e.message : '';
          } catch (_) {}
          throw new Error(detail || 'HTTP ' + res.status);
        }

        const body = await res.json();
        if (!body || !body.success || !Array.isArray(body.data) || !body.data[0]) {
          throw new Error('No station returned');
        }

        renderStation(body.data[0], specialty);
      } catch (err) {
        renderError(err.message);
      } finally {
        inFlight = false;
      }
    }

    btn.addEventListener('click', () => {
      openModal();
      loadDemo();
    });

    // Close via any element carrying data-demo-close (backdrop, X, footer Close)
    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-demo-close]')) {
        closeModal();
      }
    });

    // Escape closes
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.hidden) {
        closeModal();
      }
    });
  }

  initLiveDemo();

  /* ============================================================
     Phase 14.10 — Live-updating statistics strip
     Fetches /api/stats on load + polls every 60s while visible.
     Numbers animate when they change. Fallback: keep static HTML defaults.
     ============================================================ */

  function initStats() {
    const ids = {
      specialties:  'statSpecialties',
      stations:     'statStations',
      exams:        'statExams',
      certificates: 'statCertificates'
    };
    const els = {};
    Object.entries(ids).forEach(([k, id]) => {
      els[k] = document.getElementById(id);
    });
    if (!els.specialties) return; // Not on homepage

    const liveBadge = document.getElementById('statsLiveBadge');
    const POLL_MS = 60000;

    let pollTimer = null;
    let lastFetchAt = 0;

    function animateNumber(el, from, to, suffix) {
      const duration = 700;
      const start = performance.now();
      const tick = (now) => {
        const progress = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        const val = Math.round(from + (to - from) * eased);
        el.textContent = val + (suffix || '');
        if (progress < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }

    function updateStat(el, newValue) {
      if (!el) return;
      const suffix = el.dataset.suffix || '';
      const safeValue = Math.max(0, parseInt(newValue, 10) || 0);
      const wasAnimated = el.dataset.animated === '1';

      el.dataset.count = String(safeValue);

      if (wasAnimated) {
        const current = parseInt((el.textContent || '0').replace(/[^\d]/g, ''), 10) || 0;
        if (current !== safeValue) {
          animateNumber(el, current, safeValue, suffix);
        }
      }
      // Else: observer hasn't run yet — it will animate from 0 to new data-count when scrolled in
    }

    async function fetchStats() {
      try {
        const res = await fetch('/api/stats', { headers: { Accept: 'application/json' } });
        if (!res.ok) {
          if (liveBadge) liveBadge.classList.add('is-stale');
          return;
        }
        const body = await res.json();
        if (!body || !body.success || !body.data) {
          if (liveBadge) liveBadge.classList.add('is-stale');
          return;
        }

        const data = body.data;
        lastFetchAt = Date.now();

        if (data.databaseConnected === false) {
          if (liveBadge) liveBadge.classList.add('is-stale');
          return;
        }

        if (liveBadge) liveBadge.classList.remove('is-stale');

        updateStat(els.specialties,  data.specialties);
        updateStat(els.stations,     data.stationsGenerated);
        updateStat(els.exams,        data.examsCompleted);
        updateStat(els.certificates, data.certificatesIssued);
      } catch (err) {
        if (liveBadge) liveBadge.classList.add('is-stale');
        console.info('[Stats] fetch failed (keeping static defaults):', err.message);
      }
    }

    function schedulePoll() {
      if (pollTimer) clearTimeout(pollTimer);
      pollTimer = setTimeout(async () => {
        if (document.visibilityState === 'visible') {
          await fetchStats();
        }
        schedulePoll();
      }, POLL_MS);
    }

    // Initial fetch — fire and forget
    fetchStats();
    schedulePoll();

    // Refresh quickly when tab becomes visible again after being hidden
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && (Date.now() - lastFetchAt) > 30000) {
        fetchStats();
      }
    });
  }

  initStats();

  /* ============================================================
     Phase 14.11 — Live countdown for the mini timer in "How It Works"
     ============================================================ */

  function initHowItWorksPreview() {
    const timerEl = document.querySelector('.mini-timer-text');
    if (!timerEl) return;

    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      timerEl.textContent = '08:42';
      return;
    }

    const resetTo = 8 * 60 + 42; // 08:42
    const floor = 8 * 60;        // reset when below 08:00
    let total = resetTo;

    const fmt = (s) => {
      const m = Math.floor(s / 60);
      const sec = s % 60;
      return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
    };

    timerEl.textContent = fmt(total);
    setInterval(() => {
      total -= 1;
      if (total < floor) total = resetTo;
      timerEl.textContent = fmt(total);
    }, 1000);
  }

  initHowItWorksPreview();
})();




