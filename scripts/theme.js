// Переключение темы. Начальная тема ставится ещё в <head> (без «мигания»),
// здесь — кнопка, сохранение выбора и следование системной теме.
//
// Анимация смены — через View Transitions: браузер делает снимок страницы
// и плавно раскрывает новую тему кругом от кнопки. Страница перерисовывается
// один раз, поэтому переход не тормозит. Где View Transitions нет — тема
// меняется мгновенно.
(function () {
  const KEY = 'imperial-theme';
  const DURATION_MS = 550;
  const root = document.documentElement;
  const toggles = document.querySelectorAll('[data-theme-toggle]');
  const metaColor = document.querySelector('meta[name="theme-color"]');
  const BAR_COLORS = { dark: accountSite.background, light: accountSite.light_background };
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function getSaved() {
    try { return accountStorage.getItem(KEY); } catch (e) { return null; }
  }

  function apply(theme) {
    root.dataset.theme = theme;
    if (metaColor) metaColor.content = BAR_COLORS[theme];
    toggles.forEach(btn => {
      btn.setAttribute('aria-label', theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему');
    });
  }

  let active = null; // текущий переход: быстрый повторный клик запускает новый, старый не должен за ним убирать

  // x, y — откуда расходится круг (центр нажатой кнопки)
  function switchTo(theme, x, y) {
    if (!document.startViewTransition || reduceMotion.matches) {
      apply(theme);
      return;
    }

    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    root.classList.add('vt-theme'); // включает круговую анимацию (styles/animations.css)
    const transition = document.startViewTransition(() => apply(theme));
    active = transition;
    const cleanup = () => {
      if (active !== transition) return;
      root.classList.remove('vt-theme');
      active = null;
    };
    transition.finished.then(cleanup, cleanup);

    transition.ready.then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: DURATION_MS, easing: 'cubic-bezier(.22, .61, .36, 1)', pseudoElement: '::view-transition-new(root)' }
      );
    }).catch(() => { /* переход отменён — тема уже применена */ });
  }

  apply(root.dataset.theme === 'light' ? 'light' : 'dark');

  toggles.forEach(btn => btn.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    const rect = btn.getBoundingClientRect();
    switchTo(next, rect.left + rect.width / 2, rect.top + rect.height / 2);
    try { accountStorage.setItem(KEY, next); } catch (e) { /* приватный режим — просто не запоминаем */ }
  }));

  // Пока пользователь сам не выбрал тему — следуем настройке телефона/компьютера
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', e => {
    if (accountSite.theme === 'auto' && !getSaved()) switchTo(e.matches ? 'light' : 'dark', innerWidth / 2, innerHeight / 2);
  });
})();
