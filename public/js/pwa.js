'use strict';

(function () {
  /* ---------- Register service worker ---------- */

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/service-worker.js', { scope: '/' })
        .then((registration) => {
          console.info('[PWA] Service worker registered:', registration.scope);
        })
        .catch((err) => {
          console.warn('[PWA] Service worker registration failed:', err.message);
        });
    });
  }

  /* ---------- Install prompt capture ---------- */

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    window.__installPrompt = event;
    console.info('[PWA] Install prompt captured — window.__installPrompt');
  });

  /* ---------- Offline banner ---------- */

  function showOfflineBanner() {
    if (document.getElementById('pwa-offline-banner')) return;
    const banner = document.createElement('div');
    banner.id = 'pwa-offline-banner';
    banner.setAttribute('role', 'status');
    banner.style.cssText = [
      'position: fixed',
      'top: 0',
      'left: 0',
      'right: 0',
      'background: #9b1e1e',
      'color: #ffffff',
      'padding: 8px 16px',
      'text-align: center',
      'font-size: 13px',
      'font-weight: 600',
      'font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      'letter-spacing: 0.02em',
      'z-index: 99999',
      'box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25)'
    ].join(';');
    banner.textContent = 'You are offline — showing cached content';
    document.body.appendChild(banner);
  }

  function hideOfflineBanner() {
    const banner = document.getElementById('pwa-offline-banner');
    if (banner) banner.remove();
  }

  window.addEventListener('offline', showOfflineBanner);
  window.addEventListener('online', hideOfflineBanner);

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    // Banner after DOM ready
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', showOfflineBanner);
    } else {
      showOfflineBanner();
    }
  }
})();
