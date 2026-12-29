'use strict';

(function () {
  var STORAGE_KEY = 'clinex_theme';

  function getStored() {
    try { return localStorage.getItem(STORAGE_KEY); } catch (e) { return null; }
  }

  function currentIsDark() {
    var t = document.documentElement.getAttribute('data-theme');
    if (t === 'dark') return true;
    if (t === 'light') return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  function apply(theme) {
    if (theme === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
    else if (theme === 'light') document.documentElement.setAttribute('data-theme', 'light');
    else document.documentElement.removeAttribute('data-theme');
    updateButton();
  }

  function updateButton() {
    var btn = document.getElementById('themeToggleFab');
    if (!btn) return;
    var dark = currentIsDark();
    btn.setAttribute('aria-pressed', String(dark));
    btn.setAttribute('title', dark ? 'Switch to light mode' : 'Switch to dark mode');
    btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  }

  function toggle() {
    var next = currentIsDark() ? 'light' : 'dark';
    try { localStorage.setItem(STORAGE_KEY, next); } catch (e) {}
    apply(next);
  }

  function createButton() {
    if (document.getElementById('themeToggleFab')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'themeToggleFab';
    btn.className = 'theme-toggle-fab';
    btn.innerHTML =
      '<span class="theme-icon theme-icon-moon" aria-hidden="true">' +
        '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>' +
        '</svg>' +
      '</span>' +
      '<span class="theme-icon theme-icon-sun" aria-hidden="true">' +
        '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
          '<circle cx="12" cy="12" r="4"/>' +
          '<path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>' +
        '</svg>' +
      '</span>';
    btn.addEventListener('click', toggle);
    document.body.appendChild(btn);
    updateButton();
  }

  function init() {
    var stored = getStored();
    if (stored === 'dark' || stored === 'light') {
      apply(stored);
    } else if (!document.documentElement.getAttribute('data-theme')) {
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        document.documentElement.setAttribute('data-theme', 'dark');
      }
    }
    createButton();

    window.addEventListener('storage', function (e) {
      if (e.key !== STORAGE_KEY) return;
      if (e.newValue === 'dark' || e.newValue === 'light') apply(e.newValue);
      else apply('');
    });

    if (window.matchMedia) {
      try {
        var mq = window.matchMedia('(prefers-color-scheme: dark)');
        var handler = function (ev) {
          if (getStored()) return;
          apply(ev.matches ? 'dark' : 'light');
        };
        if (mq.addEventListener) mq.addEventListener('change', handler);
        else if (mq.addListener) mq.addListener(handler);
      } catch (e) {}
    }

    updateButton();
    console.info('[Theme] Dark mode ready. Current:', currentIsDark() ? 'dark' : 'light');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.__clinexToggleTheme = toggle;
})();
