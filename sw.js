/*
 * Copyright : Cédric Mayer, 2026
 * File : sw.js
 * Description : Offline app shell and versioned cache.
 * Main entry point :
 * - install listener: Precache all files required for offline play.
 * - activate listener: Remove obsolete caches and take control of open pages.
 * - fetch listener: Serve game pages and assets from the current cache.
 */

const cacheName = 'space-expansion-v32';
const appShell = [
  './index.html', './styles.css', './manifest.webmanifest',
  './assets/icon-192.png', './assets/icon-512.png',
  './config/game.js', './src/app.js', './src/galaxy.js', './src/game.js', './src/i18n.js', './src/map.js',
  './config/development.js', './src/development.js', './src/development-view.js',
  './config/conflict.js', './src/fleets.js', './src/campaign.js', './src/combat.js', './src/ai.js',
  './src/rules-view.js', './src/scenarios.js', './src/statistics.js',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(appShell.map(path => new Request(path, { cache: 'reload' })))));
});

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('space-expansion-') && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;

  const path = url.pathname.slice(scope.pathname.length);
  if (event.request.mode === 'navigate' && (path === '' || path === 'index.html')) {
    event.respondWith(caches.open(cacheName).then(async cache =>
      (await cache.match('./index.html')) ?? fetch(event.request)));
  } else if (appShell.includes(`./${path}`)) {
    event.respondWith(caches.open(cacheName).then(async cache =>
      (await cache.match(`./${path}`)) ?? fetch(event.request)));
  }
});
