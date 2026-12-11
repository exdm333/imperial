const VERSION = 'v11';
const CACHE = 'imperial-' + VERSION;

importScripts('scripts/site-data.js');

async function listFiles() {
  const files = [
    './', 'index.html', 'manifest.webmanifest',
    'styles/main.css', 'scripts/main.js',
    'assets/favicon.svg', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png',
    'assets/icons/maskable-512.png', 'assets/icons/apple-touch-icon.png',
  ];

  self.SITE.modules.forEach(m => m.lessons.forEach(l => files.push('pages/' + l.slug + '.html')));
  self.SITE.reference.pages.forEach(p => files.push('pages/' + p.slug + '.html'));
  (self.SITE.tools ? self.SITE.tools.pages : []).forEach(p => files.push('pages/' + p.slug + '.html'));

  // Списки стилей и скриптов берём из точек входа — дописывать их сюда не нужно
  try {
    const css = await (await fetch('styles/main.css')).text();
    for (const m of css.matchAll(/@import\s+url\("([^"]+)"\)/g)) files.push('styles/' + m[1]);
  } catch (e) { /* без сети при установке — сохранится позже */ }
  try {
    const js = await (await fetch('scripts/main.js')).text();
    for (const m of js.matchAll(/'([\w-]+\.js)'/g)) files.push('scripts/' + m[1]);
  } catch (e) { /* то же */ }

  return [...new Set(files)];
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const files = await listFiles();
    // По одному: если какого-то файла нет, остальные всё равно сохранятся
    await Promise.allSettled(files.map(file => cache.add(file)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('imperial-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Сначала из памяти (мгновенно и без интернета), параллельно обновляем из сети
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request, { ignoreSearch: true });

    const network = fetch(request)
      .then(response => {
        if (response.ok) cache.put(request, response.clone());
        return response;
      })
      .catch(() => null);

    if (cached) {
      event.waitUntil(network);
      return cached;
    }

    const response = await network;
    if (response) return response;
    if (request.mode === 'navigate') return (await cache.match('index.html')) || Response.error();
    return Response.error();
  })());
});
