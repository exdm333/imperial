const VERSION = 'v20';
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
  if (self.SITE.certificate) files.push('pages/' + self.SITE.certificate.slug + '.html');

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

// Страницы, скрипты и стили — сначала из сети: правки на сайте видны сразу, а не через одно открытие.
// Нет сети или она не ответила за NETWORK_WAIT_MS — из памяти. Картинки — сначала из памяти
// (они почти не меняются), параллельно обновляются из сети.
const NETWORK_WAIT_MS = 4000;
const isCode = url => /\.(html|js|css|webmanifest)$/.test(url.pathname) || url.pathname.endsWith('/');

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);

    // cache: 'no-cache' — браузер всё равно сверится с сервером, даже если файл лежит в его HTTP-кэше
    const network = fetch(request.mode === 'navigate' ? request.url : request, { cache: 'no-cache' })
      .then(response => {
        // Сервер перенаправил (например, /imperial → /imperial/): переход нужно отдать браузеру
        // именно как перенаправление, иначе он покажет ошибку
        if (response.redirected && request.mode === 'navigate') return Response.redirect(response.url, 302);
        if (response.ok) cache.put(request, response.clone());
        return response;
      });
    network.catch(() => { /* без сети — ответ из памяти ниже */ });

    if (request.mode === 'navigate' || isCode(url)) {
      try {
        return await Promise.race([
          network,
          new Promise((resolve, reject) => setTimeout(reject, NETWORK_WAIT_MS)),
        ]);
      } catch (e) {
        const cached = await cache.match(request, { ignoreSearch: true });
        if (cached) return cached;
        // Страницы нет в памяти и нет сети — ведём на главную. Именно перенаправлением: если отдать index.html
        // по адресу из pages/, его относительные пути к стилям и скриптам сломаются
        if (request.mode === 'navigate' && (await cache.match('index.html'))) {
          return Response.redirect(new URL('index.html', self.registration.scope).href, 302);
        }
        return network.catch(() => Response.error()); // медленная сеть без копии в памяти — ждём её
      }
    }

    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) {
      event.waitUntil(network.catch(() => {}));
      return cached;
    }
    return network.catch(() => Response.error());
  })());
});
