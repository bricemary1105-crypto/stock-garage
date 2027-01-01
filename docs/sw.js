// Garde le CODE de l'appli pour le mode hors ligne. Ne touche jamais au stock (IndexedDB).
// VERSION est calculée par « npm run version » : ne pas la changer à la main.
const VERSION = 'd8bf911906a9';
const PREFIXE = 'stock-garage-code-';
const CACHE = PREFIXE + VERSION;
const FICHIERS = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'js/app.js', 'js/base.js', 'js/db.js', 'js/menu.js',
  'js/recherche.js', 'js/scan.js', 'js/textes.js', 'vendor/zxing.min.js', 'vendor/qrcode.mjs',
  'icons/icone-180.png', 'icons/icone-192.png', 'icons/icone-512.png', 'icons/icone-masque-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const nom of await caches.keys()) if (nom.startsWith(PREFIXE) && nom !== CACHE) await caches.delete(nom);
    await self.clients.claim();
  })());
});
self.addEventListener('message', (e) => { if (e.data === 'activer') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const garde = await cache.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
    return garde ?? fetch(e.request);
  })());
});
