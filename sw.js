/* Increment VERSION for every app-shell release. Never store API, auth, or user data here. */
const VERSION = 'v74-2026-12-16';
const BASE = new URL('./', self.location).pathname;
const SHELL = [BASE, BASE + 'track.js', BASE + 'index.html', BASE + 'app/', BASE + 'app/index.html', BASE + 'drivers.html', BASE + 'landing.html', BASE + 'ui.js', BASE + 'app.js', BASE + 'pwa.js', BASE + 'motion.js', BASE + 'push.js', BASE + 'app-sections.js', BASE + 'manifest.webmanifest', BASE + 'icon-192.png', BASE + 'icon-512.png', BASE + 'icon-maskable-512.png', BASE + 'apple-touch-icon.png'];
const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(SHELL.map(url => new Request(url, {cache: 'reload'})));
    // The public SDK makes the shell usable offline. No Supabase endpoint is cached.
    try { const response = await fetch(SDK); if (response.ok) await cache.put(SDK, response); } catch (_) {}
    // Take over as soon as the new shell is cached, so a phone that keeps the app
    // open does not stay on an old version until someone taps an update banner.
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('meshwar-pwa-') && key !== VERSION) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  // Explicit allowlist: all API/auth requests, POSTs, maps and external resources use the network.
  if (request.method !== 'GET') return;
  if (url.origin !== self.location.origin && url.href !== SDK) return;
  if (request.mode === 'navigate' && url.origin === self.location.origin && url.pathname.startsWith(BASE)) {
    event.respondWith((async () => {
      try {
        // Do not replace a versioned shell with a partially deployed newer index.
        return await fetch(request);
      } catch (_) {
        // Offline: the app path falls back to the app shell, everything else to the landing page.
        const shell = url.pathname.startsWith(BASE + 'app/') ? BASE + 'app/index.html' : BASE + 'index.html';
        return (await caches.match(shell, BASE + 'index.html', BASE + 'drivers.html')) || Response.error();
      }
    })());
    return;
  }
  const isShell = url.origin === self.location.origin && SHELL.includes(url.pathname);
  if (!isShell && url.href !== SDK) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(isShell ? url.pathname : SDK);
    return cached || fetch(request);
  })());
});

// Web push: show a system notification, or hand it to a focused app window instead.
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) { try { data = { body: event.data.text() }; } catch (_) {} }
  const title = data.title || 'مشوار معايا';
  const body = data.body || '';
  const url = data.url || './';
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) w.postMessage({ type: 'push-received', title, body, url });
    if (wins.some(w => w.focused)) return;
    await self.registration.showNotification(title, {
      body,
      icon: BASE + 'icon-192.png',
      badge: BASE + 'icon-192.png',
      tag: data.tag || 'meshwar',
      renotify: true,
      dir: 'rtl',
      lang: 'ar',
      data: { url }
    });
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.location.origin)) { await w.focus(); return; }
    }
    await self.clients.openWindow(new URL(url, self.location).href);
  })());
});
