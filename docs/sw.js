/* sw.js — service worker: rende l'app disponibile offline.
   Cambia CACHE ad ogni rilascio per aggiornare i file in cache. */
const CACHE = 'offsong-v46';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './chordpro.js',
  './db.js',
  './sync.js',
  './syncmerge.js',
  './firebase-config.js',
  './env.js',
  './bpm.js',
  './invite.html',
  './invite.js',
  './logos/logo-horizontal.png',
  './vendor/qrcode.js',
  './vendor/pdf.js',
  './vendor/pdf.worker.js',
  './manifest.webmanifest',
  './favicon.ico',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-192.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-16.png',
  './icons/favicon-32.png',
  './logos/logo-horizontal-sm.png',
  './logos/logo-emblem-sm.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  // Modalità palco (cervello locale): il canale realtime e la libreria vanno
  // SEMPRE in rete, mai in cache (SSE non si può mettere in cache).
  const url = new URL(req.url);
  if (url.pathname.indexOf('/live/') !== -1 || url.pathname.endsWith('/library.json')) return;
  // Cache-first: tutto ciò che serve è precaricato; aggiorna in background.
  e.respondWith(
    caches.match(req).then(cached => {
      const net = fetch(req).then(res => {
        if (res && res.status === 200 && res.type === 'basic'){
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return res;
      }).catch(() => cached);
      return cached || net;
    })
  );
});
