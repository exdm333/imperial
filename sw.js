// Меняйте версию при публикации. До полной установки новой версии работает прежняя.
const VERSION = 'v24';
const PREFIX = 'imperial-' + new URL(self.registration.scope).pathname + '-';
const CACHE = PREFIX + VERSION;
importScripts('scripts/site-data.js', 'scripts/main.js');

async function install() {
  const cache = await caches.open(CACHE);
  const css = await fetch('styles/main.css', { cache: 'no-cache' });
  if (!css.ok) throw new Error('styles/main.css');
  await cache.put('styles/main.css', css.clone());
  const imports = [...(await css.text()).matchAll(/@import\s+url\("([^"]+)"\)/g)];
  const pages = SITE.modules.flatMap(m => m.lessons).concat(SITE.reference.pages, SITE.tools.pages);
  if (SITE.certificate) pages.push(SITE.certificate);
  const files = new Set([
    'index.html', 'manifest.webmanifest', 'scripts/main.js', ...self.scriptFiles,
    ...imports.map(m => 'styles/' + m[1]),
    ...['hub', 'mission', 'quiz', 'certificate', 'trainer', 'salary'].map(s => 'styles/' + s + '.css'),
    ...pages.map(p => 'pages/' + p.slug + '.html'),
    ...['store', 'counter', 'desk', 'packing', 'rack', 'support', 'prize'].map(name => 'assets/missions/' + name + '.webp'),
    'assets/favicon.svg', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png',
    'assets/icons/maskable-512.png', 'assets/icons/apple-touch-icon.png',
    ...['main_page.webp', 'receiving_page.webp', 'order_pickup_page.webp',
      'single_owner.webp', 'multiple_owners.webp', 'session_off.png', 'session_off_all.png',
      'sessions.png', 'turbo_exit.png'].map(file => 'assets/images/' + file),
  ]);
  // Фоновая установка не занимает все соединения, когда пользователь уже открыл урок.
  const queue = files.values();
  async function worker() {
    for (const file of queue) {
      await cache.add(new Request(file, { cache: 'no-cache', priority: 'low' }));
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  await self.skipWaiting();
}
self.addEventListener('install', event => event.waitUntil(install()));

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const stale = k => (k.startsWith(PREFIX) && k !== CACHE) || /^imperial-v\d+$/.test(k);
    await Promise.all(keys.filter(stale).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Версионный кэш. Никакого ожидания сети при переходах и повторной индексации.
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const url = new URL(request.url);
    if (url.pathname.endsWith('/')) url.pathname += 'index.html';
    const cached = await cache.match(url, { ignoreSearch: true });
    if (cached) return cached;
    try {
      return await fetch(request);
    } catch (error) {
      if (request.mode === 'navigate') return Response.redirect(new URL('index.html', self.registration.scope).href);
      throw error;
    }
  })());
});
