'use strict';

const CACHE_VERSION = 'v14';
const CACHE_NAME = 'clinex-osce-' + CACHE_VERSION;

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/exam',
  '/dashboard',
  '/learn',
  '/verify',
  '/css/styles.css',
  '/css/exam.css',
  '/css/dashboard.css',
  '/css/learn.css',
  '/css/verify.css',
  '/js/app.js',
  '/js/exam.js',
  '/js/dashboard.js',
  '/js/learn.js',
  '/js/verify.js',
  '/js/pwa.js',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/manifest.json'
];

/* ---------- Install — precache shell assets ---------- */

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) =>
        // addAll fails the whole install if one URL 404s, so use individual adds
        Promise.all(
          PRECACHE_URLS.map((url) =>
            cache.add(url).catch((err) =>
              console.warn('[SW] Precache skip:', url, err.message)
            )
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

/* ---------- Activate — remove old cache versions ---------- */

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

/* ---------- Fetch — routing strategies ---------- */

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Pass through non-GET (POST, PUT, DELETE) — API writes, etc.
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Skip cross-origin requests
  if (url.origin !== self.location.origin) return;

  // /api/* — network-first with cache fallback
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Only cache successful GET API responses
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // /admin* — never cache (protected, sensitive)
  if (url.pathname.startsWith('/admin')) return;

  // Everything else — cache-first, fallback to network then /index.html
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => {
          // Offline fallback for navigation requests
          if (request.mode === 'navigate') {
            return caches.match('/index.html');
          }
          return new Response('Offline', { status: 503 });
        });
    })
  );
});














