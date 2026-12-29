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
})();

