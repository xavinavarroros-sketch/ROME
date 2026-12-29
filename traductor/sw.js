const V = 'tr-app-6e5237bdff', F = ["./", "app.js", "asr-core.js", "book.json", "files.js", "golos-cyrillic.woff2", "golos-latin.woff2", "icon-180.png", "icon-192.png", "icon-512.png", "index.html", "manifest.webmanifest", "mic.js", "mt-core.js", "ort-wasm-simd.wasm", "ort.wasm.min.js", "phrases.json", "rules.js", "style.css", "test-es.wav", "test-ru.wav", "worker.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(async c => { for (const f of F) { const r = await fetch(f, { cache: 'reload' }); if (!r.ok) throw Error(f); await c.put(f, r); } }).then(() => self.skipWaiting())));
// Solo se borran versiones viejas de esta app: la de aprender ruso vive en el mismo dominio.
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('tr-app-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin || e.request.url.includes('/m/')) return;
  e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request).catch(() => e.request.mode === 'navigate' ? caches.open(V).then(c => c.match('./')) : Response.error())));
});
