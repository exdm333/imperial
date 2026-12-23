// Последнее обновление старого офлайн-клиента. Закрытые материалы не кэшируются.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const prefix = 'imperial-' + new URL(self.registration.scope).pathname + '-';
    const old = (await caches.keys()).filter(k => k.startsWith(prefix) || /^imperial-v\d+$/.test(k));
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
    const tabs = await self.clients.matchAll({type: 'window'});
    await self.registration.unregister();
    await Promise.allSettled(tabs.filter(tab => tab.url.startsWith(self.registration.scope))
      .map(tab => tab.navigate(tab.url)));
  })());
});
