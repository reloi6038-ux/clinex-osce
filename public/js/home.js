/**
 * ClinEx OSCE — Homepage interactions (Phase 9)
 */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function toast(msg, opts) {
    if (window.ClinEx && window.ClinEx.toast) return window.ClinEx.toast.show(msg, opts);
    console.log('[toast]', msg);
  }

  var api = window.ClinEx && window.ClinEx.api;

  /* ---------------------------------------------------------- */
  /* Footer year                                                */
  /* ---------------------------------------------------------- */
  function setYear() {
    var el = document.getElementById('current-year');
    if (el) el.textContent = String(new Date().getFullYear());
  }

  /* ---------------------------------------------------------- */
  /* Header scroll shadow                                       */
  /* ---------------------------------------------------------- */
  function initHeaderScroll() {
    var header = document.getElementById('site-header');
    if (!header) return;
    var ticking = false;
    function update() {
      header.classList.toggle('is-scrolled', window.scrollY > 20);
      ticking = false;
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { window.requestAnimationFrame(update); ticking = true; }
    }, { passive: true });
    update();
  }

  /* ---------------------------------------------------------- */
  /* Mobile menu                                                */
  /* ---------------------------------------------------------- */
  function initMobileMenu() {
    var toggle = document.querySelector('.menu-toggle');
    var nav = document.querySelector('.nav');
    if (!toggle || !nav) return;

    function close() {
      toggle.setAttribute('aria-expanded', 'false');
      nav.classList.remove('is-open');
      document.body.classList.remove('menu-open');
    }
    function open() {
      toggle.setAttribute('aria-expanded', 'true');
      nav.classList.add('is-open');
      document.body.classList.add('menu-open');
    }

    toggle.addEventListener('click', function () {
      var isOpen = toggle.getAttribute('aria-expanded') === 'true';
      if (isOpen) close(); else open();
    });

    $$('a', nav).forEach(function (link) {
      link.addEventListener('click', close);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') close();
    });
  }

  /* ---------------------------------------------------------- */
  /* Smooth anchor scroll fallback                              */
  /* ---------------------------------------------------------- */
  function initSmoothScroll() {
    if ('scrollBehavior' in document.documentElement.style) return;
    document.addEventListener('click', function (e) {
      var link = e.target.closest ? e.target.closest('a[href^="#"]') : null;
      if (!link) return;
      var id = link.getAttribute('href').slice(1);
      if (!id) return;
      var target = document.getElementById(id);
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  /* ---------------------------------------------------------- */
  /* Scroll reveal                                              */
  /* ---------------------------------------------------------- */
  function initReveal() {
    var elements = $$('[data-reveal]');
    if (!elements.length) return;

    if (!('IntersectionObserver' in window)) {
      elements.forEach(function (el) { el.classList.add('is-visible'); });
      return;
    }

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -60px 0px' });

    elements.forEach(function (el) { observer.observe(el); });
  }

  /* ---------------------------------------------------------- */
  /* Stat counters                                              */
  /* ---------------------------------------------------------- */
  function initCounters() {
    var counters = $$('[data-count-to]');
    if (!counters.length) return;

    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function animate(el) {
      var target = parseInt(el.getAttribute('data-count-to'), 10) || 0;
      var duration = parseInt(el.getAttribute('data-count-duration'), 10) || 1600;
      var prefix = el.getAttribute('data-count-prefix') || '';
      var suffix = el.getAttribute('data-count-suffix') || '';

      if (reduceMotion) {
        el.textContent = prefix + target.toLocaleString() + suffix;
        return;
      }

      var start = performance.now();
      function step(now) {
        var t = Math.min((now - start) / duration, 1);
        var eased = 1 - Math.pow(1 - t, 3);
        var value = Math.round(target * eased);
        el.textContent = prefix + value.toLocaleString() + suffix;
        if (t < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }

    if (!('IntersectionObserver' in window)) {
      counters.forEach(animate);
      return;
    }

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          animate(entry.target);
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.3 });

    counters.forEach(function (el) { observer.observe(el); });
  }

  /* ---------------------------------------------------------- */
  /* FAQ accordion                                              */
  /* ---------------------------------------------------------- */
  function initFAQ() {
    var items = $$('.faq-item');
    items.forEach(function (item) {
      var button = item.querySelector('.faq-question');
      var panel = item.querySelector('.faq-answer');
      if (!button || !panel) return;

      button.addEventListener('click', function () {
        var expanded = button.getAttribute('aria-expanded') === 'true';
        items.forEach(function (other) {
          if (other === item) return;
          var ob = other.querySelector('.faq-question');
          var op = other.querySelector('.faq-answer');
          if (ob) ob.setAttribute('aria-expanded', 'false');
          if (op) op.hidden = true;
        });
        button.setAttribute('aria-expanded', String(!expanded));
        panel.hidden = expanded;
      });
    });
  }

  /* ---------------------------------------------------------- */
  /* Specialties fetch + render                                 */
  /* ---------------------------------------------------------- */
  var FALLBACK = [
    { slug: 'general-medicine', name: 'General Medicine', category: 'medical' },
    { slug: 'general-surgery', name: 'General Surgery', category: 'surgical' },
    { slug: 'obstetrics-gynaecology', name: 'Obstetrics & Gynaecology', category: 'specialty' },
    { slug: 'paediatrics', name: 'Paediatrics', category: 'specialty' },
    { slug: 'psychiatry', name: 'Psychiatry', category: 'specialty' },
    { slug: 'emergency-medicine', name: 'Emergency Medicine', category: 'medical' },
    { slug: 'community-medicine', name: 'Community Medicine', category: 'primary-care' },
    { slug: 'family-medicine', name: 'Family Medicine', category: 'primary-care' },
    { slug: 'orthopaedics', name: 'Orthopaedics', category: 'surgical' },
    { slug: 'ophthalmology', name: 'Ophthalmology', category: 'specialty' },
    { slug: 'ent', name: 'Ear, Nose & Throat', category: 'specialty' },
    { slug: 'dermatology', name: 'Dermatology', category: 'specialty' },
    { slug: 'anaesthesia', name: 'Anaesthesia', category: 'specialty' },
    { slug: 'radiology', name: 'Radiology', category: 'diagnostic' },
    { slug: 'neurology', name: 'Neurology', category: 'specialty' },
    { slug: 'cardiology', name: 'Cardiology', category: 'specialty' },
    { slug: 'respiratory-medicine', name: 'Respiratory Medicine', category: 'specialty' },
    { slug: 'gastroenterology', name: 'Gastroenterology', category: 'specialty' },
    { slug: 'urology', name: 'Urology', category: 'surgical' },
    { slug: 'clinical-pharmacology', name: 'Clinical Pharmacology', category: 'medical' },
    { slug: 'nursing-clinical-skills', name: 'Nursing Clinical Skills', category: 'nursing' },
    { slug: 'clinical-laboratory-medicine', name: 'Clinical Laboratory Medicine', category: 'diagnostic' }
  ];

  var CATEGORY_COLORS = {
    'medical':      { bg: 'rgba(15, 163, 163, 0.14)',  fg: '#0c8a8a' },
    'surgical':     { bg: 'rgba(139, 92, 246, 0.14)',  fg: '#7c3aed' },
    'specialty':    { bg: 'rgba(236, 72, 153, 0.14)',  fg: '#db2777' },
    'nursing':      { bg: 'rgba(190, 24, 93, 0.14)',   fg: '#be185d' },
    'diagnostic':   { bg: 'rgba(79, 70, 229, 0.14)',   fg: '#4f46e5' },
    'primary-care': { bg: 'rgba(16, 185, 129, 0.14)',  fg: '#10b981' }
  };

  function buildCard(spec) {
    var colors = CATEGORY_COLORS[spec.category] || CATEGORY_COLORS.medical;
    var initial = String(spec.name || '?').trim().charAt(0).toUpperCase();

    var a = document.createElement('a');
    a.className = 'specialty-card';
    a.href = '/examination.html?specialty=' + encodeURIComponent(spec.slug);
    a.setAttribute('data-specialty-slug', spec.slug);
    a.setAttribute('aria-label', 'Start practice in ' + spec.name);

    var icon = document.createElement('span');
    icon.className = 'specialty-icon';
    icon.style.background = colors.bg;
    icon.style.color = colors.fg;
    icon.textContent = initial;

    var info = document.createElement('span');
    info.className = 'specialty-info';

    var name = document.createElement('span');
    name.className = 'specialty-name';
    name.textContent = spec.name;

    var arrow = document.createElement('span');
    arrow.className = 'specialty-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.innerHTML =
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
        '<path d="M5 12h14M13 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>';

    info.appendChild(name);
    info.appendChild(arrow);
    a.appendChild(icon);
    a.appendChild(info);

    a.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      var target = a.getAttribute('href');
      fetch('/examination.html', { method: 'HEAD' })
        .then(function (r) {
          if (r.ok) window.location.href = target;
          else {
            toast('The full examination interface for ' + spec.name +
                  ' arrives in the next update. Watch this space.',
                  { type: 'info', duration: 5000 });
          }
        })
        .catch(function () {
          toast('Could not reach the examination interface. Please try again.', { type: 'error' });
        });
    });

    return a;
  }

  function renderSpecialties(list) {
    var grid = document.querySelector('[data-specialties-grid]');
    if (!grid) return;
    grid.innerHTML = '';
    list.forEach(function (spec) { grid.appendChild(buildCard(spec)); });
  }

  function renderSkeletons(count) {
    var grid = document.querySelector('[data-specialties-grid]');
    if (!grid) return;
    grid.innerHTML = '';
    for (var i = 0; i < count; i += 1) {
      var card = document.createElement('div');
      card.className = 'specialty-card specialty-card-skeleton';
      card.innerHTML =
        '<div class="specialty-icon skeleton skeleton-circle"></div>' +
        '<div class="specialty-info">' +
          '<div class="skeleton skeleton-line-lg" style="width:80%;"></div>' +
        '</div>';
      grid.appendChild(card);
    }
  }

  function initSpecialties() {
    var grid = document.querySelector('[data-specialties-grid]');
    if (!grid) return;

    renderSkeletons(8);

    if (!api || typeof api.get !== 'function') {
      renderSpecialties(FALLBACK);
      return;
    }

    api.get('/api/examinations/options')
      .then(function (data) {
        var list = (data && data.data && data.data.specialties) || [];
        renderSpecialties(list.length ? list : FALLBACK);
      })
      .catch(function (err) {
        console.warn('[home] Specialties API failed, using fallback:', err && err.message);
        renderSpecialties(FALLBACK);
      });
  }

  /* ---------------------------------------------------------- */
  /* Back to top                                                */
  /* ---------------------------------------------------------- */
  function initBackToTop() {
    var btn = document.getElementById('back-to-top');
    if (!btn) return;
    var visible = false;
    function update() {
      var shouldShow = window.scrollY > 600;
      if (shouldShow !== visible) {
        visible = shouldShow;
        btn.classList.toggle('is-visible', visible);
      }
    }
    window.addEventListener('scroll', update, { passive: true });
    btn.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    update();
  }

  /* ---------------------------------------------------------- */
  /* Init                                                       */
  /* ---------------------------------------------------------- */
  function init() {
    setYear();
    initHeaderScroll();
    initMobileMenu();
    initSmoothScroll();
    initReveal();
    initCounters();
    initFAQ();
    initSpecialties();
    initBackToTop();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
