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
})();

