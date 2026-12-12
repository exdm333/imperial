// Общие функции для остальных скриптов: window.Imperial
//   Imperial.url(slug)       — адрес страницы урока
//   Imperial.current         — описание текущей страницы из site-data.js (или null)
//   Imperial.lessons         — все уроки по порядку обучения
//   Imperial.progress        — прогресс обучения (хранится в браузере); isLocked(slug) — урок ещё закрыт
//   Imperial.assignHeadingIds(el) — проставляет id заголовкам h2/h3 (для оглавления и поиска)
//   Imperial.estimateMinutes(el)  — примерное время на страницу (чтение или тест), мин
// При изменении прогресса на document срабатывает событие 'imperial:progress'.
(function () {
  const SITE = globalThis.SITE;
  if (!SITE) return;

  const root = window.IMPERIAL_ROOT || '';
  const KEY = 'imperial-progress';

  // Плоский список уроков в порядке обучения
  const lessons = [];
  SITE.modules.forEach((module, moduleIndex) => {
    module.lessons.forEach((lesson, index) => {
      lessons.push(Object.assign({}, lesson, { module, moduleIndex, index }));
    });
  });
  const reference = SITE.reference.pages.map((page, index) => Object.assign({}, page, { reference: true, index }));
  const tools = SITE.tools.pages.map((page, index) => Object.assign({}, page, { tool: true, index}));
  const all = lessons.concat(reference, tools);

  const url = slug => root + 'pages/' + slug + '.html';
  const home = root + 'index.html';

  const inPages = /\/pages\/[^/]*$/.test(location.pathname);
  const currentSlug = inPages ? decodeURIComponent(location.pathname.split('/').pop().replace(/\.html$/, '')) : null;
  const current = all.find(p => p.slug === currentSlug) || null;

  // ---------- Прогресс ----------
  // Отметки «пройдено» дальше первого непройденного урока остались от времени, когда порядок не соблюдался
  // (или пришли из другой вкладки со старой версией сайта). Убираем — такие уроки проходятся заново, по порядку
  function keepInOrder(data) {
    const gap = lessons.findIndex(l => !data.done[l.slug]);
    if (gap !== -1) lessons.slice(gap + 1).forEach(l => { delete data.done[l.slug]; });
    return data;
  }

  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(KEY));
      if (data && data.done && data.quiz) return keepInOrder(data);
    } catch (e) { /* повреждённые данные — начинаем заново */ }
    return { done: {}, quiz: {} };
  }

  let state = load();

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* приватный режим */ }
    document.dispatchEvent(new CustomEvent('imperial:progress'));
  }

  // Номер первого непройденного урока — «граница» обучения (если всё пройдено — длина списка)
  function frontier() {
    const i = lessons.findIndex(l => !state.done[l.slug]);
    return i === -1 ? lessons.length : i;
  }
  const lessonIndex = slug => lessons.findIndex(l => l.slug === slug);

  const progress = {
    // Урок пройден, только если пройдены и все уроки до него: отметки, сделанные не по порядку
    // (например, сохранённые до появления правила), не засчитываются, пока до урока не дойдёшь
    isDone(slug) {
      const i = lessonIndex(slug);
      return i === -1 ? Boolean(state.done[slug]) : i < frontier();
    },

    // Уроки открываются строго по порядку: открыты пройденные и первый непройденный, дальше — замок.
    // Так модуль открывается только после сданного теста предыдущего. Справочник и инструменты открыты всегда.
    isLocked(slug) {
      const i = lessonIndex(slug);
      return i !== -1 && i > frontier();
    },

    // Модуль закрыт, пока закрыт его первый урок
    isModuleLocked: module => progress.isLocked(module.lessons[0].slug),

    markDone(slug) {
      if (state.done[slug] || progress.isLocked(slug)) return;
      state.done[slug] = Date.now();
      save();
    },

    quizResult: slug => state.quiz[slug] || null,

    saveQuiz(slug, score, total, passed) {
      if (progress.isLocked(slug)) return;
      state.quiz[slug] = { score, total, passed, at: Date.now() };
      if (passed) state.done[slug] = state.done[slug] || Date.now();
      save();
    },

    moduleStats(module) {
      const total = module.lessons.length;
      const done = module.lessons.filter(l => progress.isDone(l.slug)).length;
      return { done, total, percent: total ? Math.round(done / total * 100) : 0 };
    },

    overall() {
      const done = lessons.filter(l => progress.isDone(l.slug)).length;
      return { done, total: lessons.length, percent: lessons.length ? Math.round(done / lessons.length * 100) : 0 };
    },

    // Первый непройденный урок (всего обучения или модуля)
    next(module) {
      const list = module ? lessons.filter(l => l.module === module) : lessons;
      return list.find(l => !progress.isDone(l.slug)) || null;
    },

    reset() {
      state = { done: {}, quiz: {} };
      save();
    },
  };

  // Прогресс, изменённый в другой вкладке
  window.addEventListener('storage', e => {
    if (e.key !== KEY) return;
    state = load();
    document.dispatchEvent(new CustomEvent('imperial:progress'));
  });

  // ---------- Заголовки ----------
  function slugify(text) {
    return text.toLowerCase().replace(/ё/g, 'е').trim()
      .replace(/[^a-zа-я0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'section';
  }

  // Одинаково работает и на текущей странице, и на скачанных поиском — id совпадают
  function assignHeadingIds(container) {
    const used = new Set();
    const headings = [...container.querySelectorAll('h2, h3')];
    headings.forEach(h => {
      let id = h.id || slugify(h.textContent);
      let unique = id;
      for (let n = 2; used.has(unique); n++) unique = id + '-' + n;
      h.id = unique;
      used.add(unique);
    });
    return headings;
  }

  // <span class="icon icon--check"> — иконки из styles/icons.css
  const icon = name => (name ? `<span class="icon icon--${name}" aria-hidden="true"></span>` : '');

  // Примерное время на страницу в минутах: текст — 180 слов в минуту, тест — минута на вопрос.
  // article — .doc-content (живой или из скачанной страницы)
  function estimateMinutes(article) {
    const questions = article.querySelectorAll('.quiz-q').length;
    if (questions) return questions;
    const words = article.textContent.trim().split(/\s+/).length;
    return Math.max(1, Math.round(words / 180));
  }

  const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  window.Imperial = {
    site: SITE, root, home, url, lessons, reference, tools, all,
    currentSlug, current, progress, assignHeadingIds, estimateMinutes, escapeHtml, icon,
  };
})();
