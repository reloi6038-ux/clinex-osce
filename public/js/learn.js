'use strict';

(function () {
  /* Footer year */
  const yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  /* Mobile nav */
  const navToggle = document.querySelector('.nav-toggle');
  const navMenu = document.getElementById('nav-menu');
  if (navToggle && navMenu) {
    navToggle.addEventListener('click', () => {
      const open = navMenu.classList.toggle('is-open');
      navToggle.setAttribute('aria-expanded', String(open));
    });
  }

  /* Category filter */
  const chips = Array.from(document.querySelectorAll('.filter-chip'));
  const cards = Array.from(document.querySelectorAll('.learn-card'));

  function applyFilter(filter) {
    chips.forEach((chip) => {
      const active = chip.dataset.filter === filter;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-selected', String(active));
    });

    cards.forEach((card) => {
      const match = filter === 'all' || card.dataset.category === filter;
      card.classList.toggle('is-hidden', !match);
    });
  }

  chips.forEach((chip) => {
    chip.addEventListener('click', () => applyFilter(chip.dataset.filter));
  });

  /* Keyboard support for filter chips (arrow keys cycle) */
  const filterBar = document.querySelector('.learn-filter-bar');
  if (filterBar) {
    filterBar.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const currentIndex = chips.findIndex((c) => c.classList.contains('is-active'));
      if (currentIndex === -1) return;
      e.preventDefault();
      const delta = e.key === 'ArrowRight' ? 1 : -1;
      const nextIndex = (currentIndex + delta + chips.length) % chips.length;
      chips[nextIndex].focus();
      chips[nextIndex].click();
    });
  }

  /* ============================================================
     Phase 14.25 — "Practise this" CTA per Learn card
     Each card gets a footer link to /exam?specialty=<name>.
     Rules match the card title; a data-specialty attribute on the
     <article> overrides the rule.
     ============================================================ */

  (function initPractiseCtas() {
    var cards = document.querySelectorAll('.learn-card');
    if (!cards.length) return;

    var RULES = [
      { re: /history taking|golden rules of history/i, specialty: 'General Medicine' },
      { re: /systems examination/i,                    specialty: 'Cardiology' },
      { re: /breaking bad news|spikes/i,               specialty: 'General Medicine' },
      { re: /red flag/i,                               specialty: 'Emergency Medicine' },
      { re: /written answer|structuring/i,             specialty: 'General Medicine' },
      { re: /time management/i,                        specialty: 'General Medicine' }
    ];

    function pickSpecialty(card) {
      var explicit = card.getAttribute('data-specialty');
      if (explicit && explicit.trim()) return explicit.trim();
      var titleEl = card.querySelector('.learn-card-header h2') || card.querySelector('h2');
      var title = titleEl ? titleEl.textContent : '';
      for (var i = 0; i < RULES.length; i++) {
        if (RULES[i].re.test(title)) return RULES[i].specialty;
      }
      return '';
    }

    var arrow =
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" ' +
      'stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<polyline points="9 18 15 12 9 6"/>' +
      '</svg>';

    cards.forEach(function (card) {
      if (card.querySelector('.learn-card-footer')) return;

      var specialty = pickSpecialty(card);
      var cardTitleEl = card.querySelector('.learn-card-header h2') || card.querySelector('h2');
      var cardTitle = cardTitleEl ? cardTitleEl.textContent.trim() : 'this topic';

      var footer = document.createElement('footer');
      footer.className = 'learn-card-footer';

      var meta = document.createElement('span');
      meta.className = 'learn-practise-meta';
      meta.textContent = specialty
        ? 'Practice: ' + specialty
        : 'Practice in the exam simulator';

      var link = document.createElement('a');
      link.className = 'learn-practise-btn';
      link.href = specialty
        ? '/exam?specialty=' + encodeURIComponent(specialty)
        : '/exam';
      link.setAttribute('aria-label', 'Practise ' + cardTitle + (specialty ? ' in ' + specialty : ''));
      link.innerHTML = '<span>Practise this</span>' + arrow;

      footer.appendChild(meta);
      footer.appendChild(link);
      card.appendChild(footer);
    });

    console.info('[Learn] Practise CTAs added to ' + cards.length + ' card(s).');
  })();

  /* ============================================================
     Phase 14.33 — Learn page: search + review tracking
     - Search box above the filter chips, filters by title + body
     - "Mark as reviewed" button on every card, persists to localStorage
     - Progress bar with count, fill, and Reset when >=1 reviewed
     - Combines with the existing category chip filter
     - Empty state when search yields 0
     ============================================================ */

  (function __learnSearchReview33() {
    var STORAGE_KEY = 'clinex_learn_reviewed_v1';

    function init() {
      var cards = document.querySelectorAll('.learn-card');
      if (!cards.length) {
        console.info('[Learn] No cards found — search/review skipped');
        return;
      }

      /* ---------- Reviewed state (localStorage) ---------- */

      function loadReviewed() {
        try {
          var raw = localStorage.getItem(STORAGE_KEY);
          if (!raw) return [];
          var parsed = JSON.parse(raw);
          return Array.isArray(parsed) ? parsed : [];
        } catch (e) { return []; }
      }

      function saveReviewed(ids) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(ids)); } catch (e) {}
      }

      function normalizeTitle(title) {
        return String(title || '').toLowerCase().trim()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 60);
      }

      function cardIdFromEl(card) {
        var h = card.querySelector('.learn-card-header h2') || card.querySelector('h2');
        return normalizeTitle(h ? h.textContent : '');
      }

      /* ---------- Inject review button on each card ---------- */

      var reviewed = loadReviewed();

      cards.forEach(function (card) {
        var id = cardIdFromEl(card);
        if (!id) return;
        card.dataset.cardId = id;

        var header = card.querySelector('.learn-card-header');
        if (!header) return;
        if (header.querySelector('.learn-review-btn')) return;

        var isRev = reviewed.indexOf(id) !== -1;

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'learn-review-btn' + (isRev ? ' is-reviewed' : '');
        btn.dataset.cardId = id;
        btn.setAttribute('aria-pressed', isRev ? 'true' : 'false');
        btn.setAttribute('aria-label', isRev ? 'Mark as unreviewed' : 'Mark as reviewed');
        btn.title = isRev ? 'Reviewed \u2014 click to unmark' : 'Mark as reviewed';
        btn.innerHTML =
          '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<polyline points="20 6 9 17 4 12"/>' +
          '</svg>';

        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          toggleReviewed(id, card, btn);
        });

        header.appendChild(btn);

        if (isRev) card.classList.add('is-reviewed');
      });

      function toggleReviewed(id, card, btn) {
        var list = loadReviewed();
        var idx = list.indexOf(id);
        var isNow;
        if (idx === -1) {
          list.push(id);
          isNow = true;
        } else {
          list.splice(idx, 1);
          isNow = false;
        }
        saveReviewed(list);

        btn.classList.toggle('is-reviewed', isNow);
        btn.setAttribute('aria-pressed', String(isNow));
        btn.setAttribute('aria-label', isNow ? 'Mark as unreviewed' : 'Mark as reviewed');
        btn.title = isNow ? 'Reviewed \u2014 click to unmark' : 'Mark as reviewed';
        card.classList.toggle('is-reviewed', isNow);

        updateProgress();
      }

      /* ---------- Inject search box ---------- */

      var filterBar = document.querySelector('.learn-filter-bar');
      if (!filterBar) {
        console.info('[Learn] Filter bar not found — search skipped');
        return;
      }

      var searchWrap = document.createElement('div');
      searchWrap.className = 'learn-search-wrap';
      searchWrap.innerHTML =
        '<span class="learn-search-icon" aria-hidden="true">' +
          '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
            '<circle cx="11" cy="11" r="8"/>' +
            '<line x1="21" y1="21" x2="16.65" y2="16.65"/>' +
          '</svg>' +
        '</span>' +
        '<input type="search" class="learn-search-input" id="learnSearch" placeholder="Search cards by title or content\u2026" autocomplete="off" aria-label="Search learning cards" />' +
        '<button type="button" class="learn-search-clear" id="learnSearchClear" hidden aria-label="Clear search">' +
          '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<line x1="18" y1="6" x2="6" y2="18"/>' +
            '<line x1="6" y1="6" x2="18" y2="18"/>' +
          '</svg>' +
        '</button>';

      filterBar.parentNode.insertBefore(searchWrap, filterBar);

      var searchInput = document.getElementById('learnSearch');
      var searchClear = document.getElementById('learnSearchClear');

      /* ---------- Inject progress bar above the grid ---------- */

      var grid = document.getElementById('learnGrid');
      if (!grid || !grid.parentNode) {
        console.info('[Learn] learnGrid not found — progress skipped');
        return;
      }

      var progressWrap = document.createElement('div');
      progressWrap.className = 'learn-progress';
      progressWrap.id = 'learnProgress';
      progressWrap.innerHTML =
        '<span class="learn-progress-text"><strong>0</strong> of <strong>' + cards.length + '</strong> topics reviewed</span>' +
        '<div class="learn-progress-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="Review progress">' +
          '<div class="learn-progress-fill"></div>' +
        '</div>' +
        '<button type="button" class="learn-progress-reset" id="learnProgressReset" hidden>Reset</button>';

      grid.parentNode.insertBefore(progressWrap, grid);

      /* ---------- Empty state ---------- */

      var emptyState = document.createElement('div');
      emptyState.className = 'learn-empty';
      emptyState.id = 'learnEmpty';
      emptyState.hidden = true;
      emptyState.innerHTML =
        '<p>No cards match your search.</p>' +
        '<button type="button" id="learnEmptyClear">Clear search</button>';

      grid.parentNode.insertBefore(emptyState, grid.nextSibling);

      /* ---------- Combined filter (category + search) ---------- */

      function cardSearchText(card) {
        var h = card.querySelector('.learn-card-header');
        var b = card.querySelector('.learn-card-body');
        return ((h ? h.textContent : '') + ' ' + (b ? b.textContent : '')).toLowerCase();
      }

      function applyCombinedFilter() {
        var activeChip = document.querySelector('.filter-chip.is-active');
        var activeCategory = activeChip ? (activeChip.dataset.filter || 'all') : 'all';
        var q = (searchInput.value || '').trim().toLowerCase();

        var visible = 0;
        cards.forEach(function (card) {
          var catMatch = activeCategory === 'all' || card.dataset.category === activeCategory;
          var searchMatch = !q || cardSearchText(card).indexOf(q) !== -1;
          var show = catMatch && searchMatch;
          card.classList.toggle('is-hidden', !show);
          if (show) visible++;
        });

        emptyState.hidden = visible > 0;
        searchClear.hidden = !q;
      }

      /* ---------- Progress update ---------- */

      function updateProgress() {
        var list = loadReviewed();
        var total = cards.length;
        var count = 0;
        cards.forEach(function (card) {
          if (card.dataset.cardId && list.indexOf(card.dataset.cardId) !== -1) count++;
        });
        var pct = total ? Math.round((count / total) * 100) : 0;

        var textEl = progressWrap.querySelector('.learn-progress-text');
        var fillEl = progressWrap.querySelector('.learn-progress-fill');
        var barEl = progressWrap.querySelector('.learn-progress-bar');
        var resetBtn = progressWrap.querySelector('.learn-progress-reset');

        textEl.innerHTML = '<strong>' + count + '</strong> of <strong>' + total + '</strong> topics reviewed';
        fillEl.style.width = pct + '%';
        barEl.setAttribute('aria-valuenow', String(pct));
        resetBtn.hidden = count === 0;
      }

      /* ---------- Event wiring ---------- */

      searchInput.addEventListener('input', applyCombinedFilter);

      searchClear.addEventListener('click', function () {
        searchInput.value = '';
        applyCombinedFilter();
        searchInput.focus();
      });

      // After a category chip is clicked, the existing learn.js handler sets
      // .is-active on the chip and .is-hidden on cards. Our delegated listener
      // on the filter bar fires after and re-applies the combined filter.
      filterBar.addEventListener('click', function (e) {
        if (e.target.closest('.filter-chip')) {
          applyCombinedFilter();
        }
      });

      var emptyClear = document.getElementById('learnEmptyClear');
      if (emptyClear) {
        emptyClear.addEventListener('click', function () {
          searchInput.value = '';
          applyCombinedFilter();
          searchInput.focus();
        });
      }

      var resetBtn = document.getElementById('learnProgressReset');
      if (resetBtn) {
        resetBtn.addEventListener('click', function () {
          if (!window.confirm('Reset all reviewed topics?')) return;
          saveReviewed([]);
          cards.forEach(function (card) {
            card.classList.remove('is-reviewed');
            var btn = card.querySelector('.learn-review-btn');
            if (btn) {
              btn.classList.remove('is-reviewed');
              btn.setAttribute('aria-pressed', 'false');
              btn.setAttribute('aria-label', 'Mark as reviewed');
              btn.title = 'Mark as reviewed';
            }
          });
          updateProgress();
        });
      }

      /* ---------- Init ---------- */

      updateProgress();
      applyCombinedFilter();

      console.info('[Learn] Search + review tracking ready (Phase 14.33)');
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  })();
})();


