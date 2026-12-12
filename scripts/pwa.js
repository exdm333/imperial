// Установка на телефон и работа без интернета (Service Worker — файл sw.js в корне сайта).
// Работает только на опубликованном сайте (https), при открытии с диска — пропускается.
(function () {
  const I = window.Imperial;
  if (!I || !('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;

  function register() {
    // updateViaCache: 'none' — новая версия sw.js и site-data.js подхватывается сразу, мимо HTTP-кэша
    navigator.serviceWorker.register(I.root + 'sw.js', { updateViaCache: 'none' })
      .then(reg => reg.update())
      .catch(() => { /* без офлайна сайт всё равно работает */ });
  }
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register);

  // ---------- Кнопка «Установить» (Android, Chrome, Edge) ----------
  const cards = document.querySelectorAll('[data-install-card]');
  const buttons = document.querySelectorAll('[data-install]');
  const iosHints = document.querySelectorAll('[data-ios-hint]');
  let deferred = null;

  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone) return; // уже установлено

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferred = e;
    cards.forEach(c => { c.hidden = false; });
    buttons.forEach(b => { b.hidden = false; });
  });

  buttons.forEach(btn => btn.addEventListener('click', async () => {
    if (!deferred) return;
    deferred.prompt();
    await deferred.userChoice;
    deferred = null;
    cards.forEach(c => { c.hidden = true; });
  }));

  window.addEventListener('appinstalled', () => cards.forEach(c => { c.hidden = true; }));

  // ---------- iPhone / iPad: кнопки установки нет, показываем подсказку ----------
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIos) {
    cards.forEach(c => { c.hidden = false; });
    iosHints.forEach(h => { h.hidden = false; });
  }
})();
