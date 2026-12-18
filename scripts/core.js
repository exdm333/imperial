// Общие функции для остальных скриптов: window.Imperial
//   Imperial.url(slug)       — адрес страницы урока; Imperial.certificateUrl — страница сертификата
//   Imperial.current         — описание текущей страницы из site-data.js (или null)
//   Imperial.lessons         — все уроки по порядку обучения
//   Imperial.progress        — прогресс обучения (хранится в браузере); isLocked(slug) — урок ещё закрыт;
//                              history() — подробности для статистики и сертификата (попытки тестов, время, дни)
//   Imperial.assignHeadingIds(el) — проставляет id заголовкам h2/h3 (для оглавления и поиска)
//   Imperial.estimateMinutes(el)  — примерное время на страницу (чтение или тест), мин
// При изменении прогресса на document срабатывает событие 'imperial:progress'.
(function () {
  const SITE = globalThis.SITE;
  if (!SITE) return;

  // Одинаковая подстановка на странице, в заданиях и в поисковом индексе.
  function applySettings(root) {
    root.querySelectorAll('[data-salary-value]').forEach(el => {
      el.textContent = SITE.salary[el.dataset.salaryValue];
    });
    root.querySelectorAll('[data-shift]').forEach(el => {
      el.textContent = SITE.shift[el.dataset.shift];
    });
    root.querySelectorAll('[data-answer-shift]').forEach(q => {
      q.dataset.answer = SITE.shift[q.dataset.answerShift];
    });
  }
  applySettings(document);

  const root = window.IMPERIAL_ROOT || '';
  const KEY = 'imperial-progress';
  // Время на уроках и дни занятий — отдельно: пишется часто и не должно перерисовывать меню в других вкладках
  const ACTIVITY_KEY = 'imperial-activity';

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
  const certificateUrl = SITE.certificate ? url(SITE.certificate.slug) : null;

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
  let firstIncomplete = frontier();

  function save() {
    firstIncomplete = frontier();
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* приватный режим */ }
    document.dispatchEvent(new CustomEvent('imperial:progress'));
  }

  // ---------- Время и дни занятий ----------
  // { started: время первого урока, time: { slug: секунды на странице }, days: ['2026-12-12', …] }
  function loadActivity() {
    try {
      const a = JSON.parse(localStorage.getItem(ACTIVITY_KEY));
      if (a && typeof a === 'object') return { started: a.started || null, time: a.time || {}, days: a.days || [] };
    } catch (e) { /* повреждённые данные — начинаем заново */ }
    return { started: null, time: {}, days: [] };
  }

  // Читаем свежую копию перед записью: другая вкладка могла добавить своё время
  function updateActivity(change) {
    const a = loadActivity();
    change(a);
    try { localStorage.setItem(ACTIVITY_KEY, JSON.stringify(a)); } catch (e) { /* приватный режим */ }
  }

  const dayKey = (ts = Date.now()) => {
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  // Отметить день занятий (и начало обучения, если это первый раз)
  function touch() {
    updateActivity(a => {
      if (!a.started) a.started = Date.now();
      if (!a.days.includes(dayKey())) a.days.push(dayKey());
    });
  }

  // Номер первого непройденного урока — «граница» обучения (если всё пройдено — длина списка)
  function frontier() {
    const i = lessons.findIndex(l => !state.done[l.slug]);
    return i === -1 ? lessons.length : i;
  }
  const positions = new Map(lessons.map((lesson, i) => [lesson.slug, i]));
  const lessonIndex = slug => positions.get(slug) ?? -1;

  const progress = {
    // Урок пройден, только если пройдены и все уроки до него: отметки, сделанные не по порядку
    // (например, сохранённые до появления правила), не засчитываются, пока до урока не дойдёшь
    isDone(slug) {
      const i = lessonIndex(slug);
      return i === -1 ? Boolean(state.done[slug]) : i < firstIncomplete;
    },

    // Уроки открываются строго по порядку: открыты пройденные и первый непройденный, дальше — замок.
    // Так модуль открывается только после сданного теста предыдущего. Справочник и инструменты открыты всегда.
    isLocked(slug) {
      const i = lessonIndex(slug);
      return i !== -1 && i > firstIncomplete;
    },

    // Модуль закрыт, пока закрыт его первый урок
    isModuleLocked: module => progress.isLocked(module.lessons[0].slug),

    markDone(slug) {
      if (state.done[slug] || progress.isLocked(slug)) return;
      state.done[slug] = Date.now();
      touch();
      save();
    },

    quizResult: slug => state.quiz[slug] || null,

    // score, total, passed — последняя попытка (так было всегда, это читают меню и главная).
    // Для статистики дополнительно: attempts — число попыток, first / best — первая и лучшая попытки,
    // passedOn — с какой попытки сдан, pass — порог зачёта, %. В прогрессе, сохранённом до этого,
    // таких полей нет — статистика показывает там «—»
    saveQuiz(slug, score, total, passed, pass) {
      if (progress.isLocked(slug)) return;
      const now = Date.now();
      const prev = state.quiz[slug];
      const attempt = { score, total, at: now };
      const legacy = prev && !prev.attempts;
      const attempts = prev ? (prev.attempts || 0) + 1 : 1;
      const prevBest = prev && (prev.best || { score: prev.score, total: prev.total, at: prev.at });
      const better = !prevBest || score / total > prevBest.score / prevBest.total;
      // С какой попытки сдан — известно, только если все попытки посчитаны
      let passedOn = prev ? prev.passedOn || null : null;
      if (!passedOn && passed && !legacy && !(prev && prev.passed)) passedOn = attempts;
      state.quiz[slug] = {
        score, total, passed, at: now,
        attempts: legacy ? null : attempts,
        first: prev ? (prev.first || null) : attempt,
        best: better ? attempt : prevBest,
        passedOn,
        passedAt: (prev && prev.passedAt) || (passed ? now : null),
        pass: pass || (prev && prev.pass) || null,
      };
      if (passed) state.done[slug] = state.done[slug] || now;
      touch();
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

    // Всё, что нужно для статистики: только уроки, засчитанные по порядку
    history() {
      const a = loadActivity();
      const done = {};
      lessons.forEach(l => { if (progress.isDone(l.slug)) done[l.slug] = state.done[l.slug]; });
      return { started: a.started, days: a.days.slice(), time: Object.assign({}, a.time), done, quiz: JSON.parse(JSON.stringify(state.quiz)) };
    },

    reset() {
      state = { done: {}, quiz: {} };
      // Вместе с прогрессом — всё личное: время на уроках, ФИО для сертификата, результаты тренажёра, расчёт зарплаты.
      // Иначе следующий сотрудник за этим же компьютером увидит чужие данные
      [...lessons.map(l => 'imperial-mission:' + l.slug), ACTIVITY_KEY, 'imperial-certificate', 'imperial-trainer', 'imperial-salary', 'imperial-barcode'].forEach(key => {
        try { localStorage.removeItem(key); } catch (e) { /* ничего */ }
      });
      save();
    },
  };

  // ---------- Учёт времени на уроке ----------
  // Считаем только время, когда вкладка на экране и человек что-то делал за последние 2 минуты:
  // открытая и забытая вкладка не накручивает часы. Копим и записываем раз в 30 секунд и при уходе
  function trackTime(slug) {
    const IDLE_MS = 120000;
    const TICK_MS = 5000;
    let lastActive = Date.now();
    let pending = 0;
    const wake = () => { lastActive = Date.now(); };
    ['scroll', 'pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach(type => window.addEventListener(type, wake, { passive: true }));

    function flush() {
      if (!pending) return;
      const seconds = pending;
      pending = 0;
      updateActivity(a => { a.time[slug] = (a.time[slug] || 0) + seconds; });
    }
    setInterval(() => {
      if (document.visibilityState !== 'visible' || Date.now() - lastActive > IDLE_MS) return;
      pending += TICK_MS / 1000;
      if (pending >= 30) flush();
    }, TICK_MS);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
    window.addEventListener('pagehide', flush);
    touch();
  }

  // Открыт урок или тест (не справочник и не закрытый урок) — считаем время
  if (current && !current.reference && !current.tool && !progress.isLocked(current.slug)) trackTime(current.slug);

  // Прогресс, изменённый в другой вкладке
  window.addEventListener('storage', e => {
    if (e.key !== KEY) return;
    state = load();
    firstIncomplete = frontier();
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

  function shuffle(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  window.Imperial = {
    shuffle,
    site: SITE, root, home, url, certificateUrl, lessons, reference, tools, all,
    currentSlug, current, progress, assignHeadingIds, applySettings, estimateMinutes, escapeHtml, icon,
  };
})();
