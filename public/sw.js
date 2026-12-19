// Erst Netz, dann Kopie: online immer aktuell, offline startet die App trotzdem.
const CACHE = 'kino-v7';
const SHELL = ['./', 'style.css', 'app.js', 'logic.js', 'cinemas.js', 'config.js', 'crypto.js', 'fonts/archivo-latin-wdth-normal.woff2', 'fonts/archivo-latin-ext-wdth-normal.woff2', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('kino-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Das Programm merkt sich die App selbst. Aus dem Cache sähe es frisch aus, und der Offline-Hinweis fehlte.
  if (url.pathname.includes('/programm.')) return;
  // Immer beim Server nachfragen: GitHub Pages erlaubt sonst zehn Minuten alte Dateien.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
    return res;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) ?? Response.error()));
});
