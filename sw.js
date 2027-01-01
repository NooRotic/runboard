// Keeps the app for no-signal use. Cache-first; the cache name carries the build stamp,
// so each new build replaces the old copy on the phone the next time it opens.
// The card reader (about 7 MB) has its own cache, named by the reader's version, so a new build
// doesn't fetch it again. The page asks for it once it is up, so it never slows the app down.
const CACHE = 'runboard-202701010552';
const OCR = 'runboard-ocr-7.0.0';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'wordmark.woff2', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable.png'];
const OCR_FILES = ['ocr/tesseract.min.js', 'ocr/worker.min.js', 'ocr/tesseract-core-simd-lstm.wasm.js', 'ocr/eng.traineddata.gz'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('runboard-') && k !== CACHE && k !== OCR).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
const warmOcr = () => caches.open(OCR).then(async (c) => {
  for (const f of OCR_FILES) if (!(await c.match(f))) await c.add(f).catch(() => {});
}).catch(() => {});
self.addEventListener('message', (e) => { if (e.data === 'warm-ocr') e.waitUntil(warmOcr()); });
// Tapping a watch-glance notification focuses the app if it's open, else opens it.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    for (const c of cs) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const ocr = url.pathname.includes('/ocr/');
  e.respondWith(caches.open(ocr ? OCR : CACHE).then((c) => c.match(e.request, { ignoreSearch: true }).then((hit) => hit
    || fetch(e.request).then((r) => { if (ocr && r.ok) c.put(e.request, r.clone()); return r; }))));
});
