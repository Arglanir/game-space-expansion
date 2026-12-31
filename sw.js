/*
 * Copyright : Cédric Mayer, 2026
 * File : sw.js
 * Description : Offline app shell and versioned cache.
 * Main entry point :
 * - install listener: Precache all files required for offline play.
 * - activate listener: Remove obsolete caches and take control of open pages.
 * - fetch listener: Serve game pages and assets from the current cache.
 */

const cacheName = 'space-expansion-v36';
const sampleIndex = './assets/music/samples/index.json';
const appShell = [
  './index.html', './styles.css', './manifest.webmanifest',
  './assets/icon-192.png', './assets/icon-512.png',
  './config/game.js', './src/app.js', './src/galaxy.js', './src/game.js', './src/i18n.js', './src/map.js',
  './config/development.js', './src/development.js', './src/development-view.js',
  './config/conflict.js', './src/fleets.js', './src/campaign.js', './src/combat.js', './src/ai.js',
  './src/rules-view.js', './src/scenarios.js', './src/statistics.js', './src/music.js',
  './assets/music/partition.json', './assets/music/score.js', './assets/music/player.js', sampleIndex,
  './assets/music/editor.html', './assets/music/editor.css', './assets/music/editor.js',
  './assets/music/measures.js',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(appShell.map(path => new Request(path, { cache: 'reload' })));
    try {
      const index = await (await cache.match(sampleIndex)).json();
      const paths = Object.entries(index).filter(([id, notes]) => /^[a-z][a-z0-9_-]{0,39}$/.test(id) && Array.isArray(notes))
        .flatMap(([id, notes]) => [...new Set(notes)].filter(note => Number.isInteger(note) && note >= 0 && note <= 127)
          .map(note => `./assets/music/samples/${id}/${note}.wav`));
      await Promise.allSettled(paths.map(path => cache.add(new Request(path, { cache: 'reload' }))));
    } catch { /* Keep the game available with synthesized music. */ }
  })());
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
  } else if (/^assets\/music\/samples\/[a-z][a-z0-9_-]{0,39}\/\d{1,3}\.wav$/.test(path)) {
    event.respondWith(caches.open(cacheName).then(async cache => {
      const cached = await cache.match(event.request);
      if (cached) return cached;
      const response = await fetch(event.request);
      if (response.ok) await cache.put(event.request, response.clone()).catch(() => {});
      return response;
    }));
  }
});
