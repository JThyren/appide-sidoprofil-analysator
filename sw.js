// Gör appen körbar utan nät. Höj VERSION när någon fil ändras.
const VERSION = 'sidoprofil-15';
const FILES = [
  './', 'css/app.css', 'fonts/schibsted-grotesk-latin-wght-normal.woff2', 'manifest.webmanifest',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'img/front.jpg',
  ...['app', 'camera', 'card', 'demo', 'detect', 'exif', 'front', 'geometry', 'head', 'head-demo', 'helvetica', 'info', 'mesh', 'morph', 'overlay', 'pdf', 'relief', 'scan', 'sclera', 'shot', 'sides', 'stage', 'text', 'view3d', 'viewer', 'zoom'].map((n) => `js/${n}.js`),
];
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('sidoprofil-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
