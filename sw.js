const VERSION = 'v15';
// В имени кэша — папка сайта: копии на одном домене (например, user.github.io/imperial и /imperial-dev)
// не стирают кэш друг друга
const PREFIX = 'imperial-' + new URL(self.registration.scope).pathname + '-';
const CACHE = PREFIX + VERSION;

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
    const css = await (await fetch('styles/main.css', { cache: 'reload' })).text();
    for (const m of css.matchAll(/@import\s+url\("([^"]+)"\)/g)) files.push('styles/' + m[1]);
  } catch (e) { /* без сети при установке — сохранится позже */ }
  try {
    const js = await (await fetch('scripts/main.js', { cache: 'reload' })).text();
    for (const m of js.matchAll(/'([\w-]+\.js)'/g)) files.push('scripts/' + m[1]);
  } catch (e) { /* то же */ }

  return [...new Set(files)];
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const files = await listFiles();
    // По одному: если какого-то файла нет, остальные всё равно сохранятся.
    // cache: 'reload' — мимо HTTP-кэша браузера, иначе новая версия могла бы сохранить старые файлы
    await Promise.allSettled(files.map(file => cache.add(new Request(file, { cache: 'reload' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // Свои старые версии и кэши прежнего формата имени (imperial-v14 и раньше)
    const stale = k => (k.startsWith(PREFIX) && k !== CACHE) || /^imperial-v\d+$/.test(k);
    await Promise.all(keys.filter(stale).map(k => caches.delete(k)));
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
    // Страницы нет в памяти и нет сети — ведём на главную. Именно перенаправлением: если отдать index.html
    // по адресу из pages/, его относительные пути к стилям и скриптам сломаются
    if (request.mode === 'navigate' && (await cache.match('index.html'))) {
      return Response.redirect(new URL('index.html', self.registration.scope).href, 302);
    }
    return Response.error();
  })());
});
