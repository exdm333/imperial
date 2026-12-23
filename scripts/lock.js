// Уроки открываются по порядку (правило — Imperial.progress.isLocked в core.js).
// 1. Закрытый урок открыли по прямой ссылке — вместо текста экран «Урок пока закрыт»
//    с путём по модулю и кнопкой к уроку, с которого нужно продолжить.
// 2. Ссылки на закрытые уроки по всему сайту (меню, карточки, маршрут, поиск, ссылки в тексте)
//    получают data-locked — по нему стили показывают замок. Нажатие не уводит на урок,
//    а показывает подсказку, что пройти сначала.
// 3. Урок пройден — замки обновляются сразу; открытая закрытая страница перезагружается уже открытой.
// Imperial.decorateLocks(root) — отметить ссылки в только что построенном блоке (например, в результатах поиска).
// Загружается сразу после core.js — до скриптов, которые разбирают текст урока.
(function () {
  const I = window.Imperial;
  if (!I) return;

  const kind = page => (page.type === 'quiz' ? 'тест' : 'урок');

  // Адрес ссылки → урок из site-data.js (или null)
  function lessonOf(a) {
    const href = a.getAttribute('href');
    if (!href || href.startsWith('#') || a.target === '_blank') return null;
    let url;
    try { url = new URL(a.href, location.href); } catch (e) { return null; }
    const m = url.pathname.match(/\/pages\/([^/]+?)(?:\.html)?$/);
    if (!m) return null;
    const slug = decodeURIComponent(m[1]);
    return I.lessons.find(l => l.slug === slug) || null;
  }

  function decorateLocks(root) {
    (root || document).querySelectorAll('a[href]').forEach(a => {
      const lesson = lessonOf(a);
      const locked = Boolean(lesson && I.progress.isLocked(lesson.slug));
      if (locked === a.hasAttribute('data-locked')) return;
      if (locked) {
        a.setAttribute('data-locked', '');
        a.setAttribute('aria-disabled', 'true');
        a.dataset.lockTitle = a.title || '';
        a.title = `Откроется, когда пройдёте предыдущие уроки`;
      } else {
        a.removeAttribute('data-locked');
        a.removeAttribute('aria-disabled');
        a.title = a.dataset.lockTitle || '';
        if (!a.title) a.removeAttribute('title');
        delete a.dataset.lockTitle;
        // Только что открылся — короткая вспышка, чтобы заметили
        a.classList.remove('is-unlocked');
        void a.offsetWidth;
        a.classList.add('is-unlocked');
      }
    });
  }
  I.decorateLocks = decorateLocks;

  // ---------- Подсказка при нажатии на закрытый урок ----------
  // Общим уведомлением (scripts/notify.js), текст — SITE.messages.lessonLocked в scripts/site-data.js.
  // id — повторные нажатия заменяют подсказку, а не копят их стопкой
  function hint(lesson, from) {
    const next = I.progress.next();
    const msg = I.message('lessonLocked', { lesson: lesson.title, next: next ? next.title : '' });
    I.toast(Object.assign(msg, { id: 'lesson-locked', href: next ? I.url(next.slug) : null, action: next ? msg.action : null }));

    // Нажатая ссылка «вздрагивает»
    if (from) {
      from.classList.remove('is-denied');
      void from.offsetWidth;
      from.classList.add('is-denied');
    }
  }

  document.addEventListener('click', e => {
    const a = e.target.closest('a[href]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const lesson = lessonOf(a);
    if (!lesson || !I.progress.isLocked(lesson.slug)) return;
    e.preventDefault();
    e.stopPropagation();
    // A fast click on “Next” may arrive before the automatic save is confirmed.
    if (accountStorage.completing) {
      accountStorage.completing.then(() => {
        if (!I.progress.isLocked(lesson.slug)) accountStorage.navigate(a.href);
        else hint(lesson, a);
      }).catch(() => {});
      return;
    }
    hint(lesson, a);
  }, true);

  // ---------- Текущая страница закрыта ----------
  const page = I.current;
  const article = document.querySelector('.doc-content');
  if (page && article && I.progress.isLocked(page.slug)) {
    I.locked = true;
    document.documentElement.classList.add('is-locked-page');
    const next = I.progress.next();
    const prevModule = page.moduleIndex > 0 && next && next.moduleIndex < page.moduleIndex ? next.module : null;
    const moduleLessons = I.lessons.filter(l => l.module === page.module);
    const path = moduleLessons.map(l => {
      const state = I.progress.isDone(l.slug) ? 'is-done' : l.slug === page.slug ? 'is-here' : I.progress.isLocked(l.slug) ? 'is-locked' : 'is-open';
      const icon = state === 'is-done' ? I.icon('check') : state === 'is-open' ? I.icon('arrow-right') : I.icon('lock');
      const title = I.escapeHtml(l.title);
      return `<li class="${state}"><span class="lock-path-dot">${icon}</span>${state === 'is-open' ? `<a href="${I.url(l.slug)}">${title}</a>` : `<span>${title}</span>`}</li>`;
    }).join('');

    article.innerHTML = `
      <div class="lock-screen">
        <div class="lock-badge" aria-hidden="true">${I.icon('lock')}</div>
        <h1>${I.escapeHtml(page.title)}</h1>
        <p class="lead">Этот ${kind(page)} пока закрыт. Обучение идёт по порядку: ${kind(page)} откроется, когда вы пройдёте предыдущие уроки${prevModule ? ` и сдадите тест модуля «${I.escapeHtml(prevModule.title)}»` : ''}.</p>
        ${next ? `<a class="btn btn--gold lock-continue" data-slot="button" data-size="lg" href="${I.url(next.slug)}">Продолжить: ${I.escapeHtml(next.title)} ${I.icon('arrow-right')}</a>` : ''}
        <div class="lock-path">
          <div class="lock-path-title">Модуль ${page.moduleIndex + 1} · ${I.escapeHtml(page.module.title)}</div>
          <ol>${path}</ol>
        </div>
      </div>`;

    // Открылся в другой вкладке — показываем урок
    document.addEventListener('imperial:progress', () => {
      if (!I.progress.isLocked(page.slug)) location.reload();
    });
  }

  // ---------- Отметки на ссылках ----------
  // После загрузки (меню, главная, футер уже построены) и после каждого изменения прогресса —
  // в следующем такте, когда блоки уже перестроились
  window.addEventListener('load', () => decorateLocks());
  if (document.readyState === 'complete') decorateLocks();
  document.addEventListener('imperial:progress', () => setTimeout(() => decorateLocks(), 0));
})();
