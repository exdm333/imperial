// Главная: кольцо прогресса, «Продолжить», цифры, время на обучение, модули, справочник, инструменты, тесты, совет дня.
// Всё строится из scripts/site-data.js — при добавлении урока главная обновится сама.
(function () {
  const I = window.Imperial;
  const modulesEl = document.querySelector('[data-hub-modules]');
  if (!I || !modulesEl) return;

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const ring = document.querySelector('[data-hub-ring]');
  const percentEl = document.querySelector('[data-hub-progress-text]');
  const ringMeta = document.querySelector('[data-hub-ring-meta]');
  const nextTitle = document.querySelector('[data-hub-next-title]');
  const continueBtn = document.querySelector('[data-hub-continue]');
  const menuBtn = document.querySelector('[data-hub-menu]');
  const referenceEl = document.querySelector('[data-hub-reference]');
  const testsEl = document.querySelector('[data-hub-tests]');
  const testsCard = document.querySelector('[data-hub-tests-card]');
  const toolsEl = document.querySelector('[data-hub-tools]');
  const toolsCard = document.querySelector('[data-hub-tools-card]');
  const resetBtn = document.querySelector('[data-progress-reset]');
  const quizzes = I.lessons.filter(l => l.type === 'quiz');

  // В свёрнутом списке остаются ближайший тест и два соседних.
  const testsToggle = document.querySelector('.tests-toggle');
  function showTests() {
    if (!testsToggle) return;
    testsToggle.hidden = quizzes.length <= 3;
    const all = testsToggle.getAttribute('aria-expanded') === 'true';
    const next = quizzes.findIndex(q => !I.progress.isDone(q.slug));
    const first = Math.max(0, Math.min(next < 0 ? 0 : next, quizzes.length - 3));
    [...testsEl.children].forEach((li, i) => { li.hidden = !all && (i < first || i >= first + 3); });
    testsToggle.textContent = all ? 'Свернуть список' : `Все тесты (${quizzes.length})`;
  }
  if (testsToggle) testsToggle.addEventListener('click', () => {
    testsToggle.setAttribute('aria-expanded', testsToggle.getAttribute('aria-expanded') !== 'true');
    showTests();
  });

  // 1 урок, 2 урока, 5 уроков
  function plural(n, forms) {
    const a = n % 10, b = n % 100;
    return forms[a === 1 && b !== 11 ? 0 : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 1 : 2];
  }

  // Цифры в главном экране; data-count подхватит counter.js (он загружается позже)
  const counts = {
    modules: [I.site.modules.length, ['модуль', 'модуля', 'модулей']],
    lessons: [I.lessons.length - quizzes.length, ['урок', 'урока', 'уроков']],
    tests: [quizzes.length, ['тест', 'теста', 'тестов']],
    reference: [I.reference.length, ['раздел справочника', 'раздела справочника', 'разделов справочника']],
  };
  document.querySelectorAll('[data-hub-stat]').forEach(el => {
    const [n, forms] = counts[el.dataset.hubStat] || [];
    if (n === undefined) return;
    const num = el.querySelector('b');
    num.dataset.count = n;
    num.textContent = n;
    el.querySelector('span').textContent = plural(n, forms);
  });

  // Процент в кольце считается синхронно с заполнением (задержка и длительность — как у .ring-fill в hub.css)
  function countPercent(to) {
    const from = parseInt(percentEl.textContent, 10) || 0;
    if (reduceMotion.matches || from === to) {
      percentEl.textContent = to + '%';
      return;
    }
    const start = performance.now() + 600;
    function frame(now) {
      const t = Math.min(Math.max((now - start) / 1400, 0), 1);
      const eased = 1 - Math.pow(1 - t, 3);
      percentEl.textContent = Math.round(from + (to - from) * eased) + '%';
      if (t < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function render() {
    const overall = I.progress.overall();
    const next = I.progress.next();

    if (ring) {
      ring.classList.toggle('is-empty', overall.percent === 0);
      // Двойной кадр — чтобы заполнение анимировалось и при первой отрисовке
      requestAnimationFrame(() => requestAnimationFrame(() => {
        ring.style.strokeDashoffset = 100 - overall.percent;
      }));
    }
    if (percentEl) countPercent(overall.percent);
    if (ringMeta) ringMeta.textContent = `${overall.done} из ${overall.total} пройдено`;
    if (nextTitle) nextTitle.textContent = next ? stripBrackets(next.title) : 'Обучение завершено';

    if (continueBtn) {
      // Всё пройдено — кнопка ведёт к сертификату
      const toCertificate = !next && I.certificateUrl;
      continueBtn.href = toCertificate ? I.certificateUrl : I.url((next || I.lessons[0]).slug);
      continueBtn.querySelector('[data-label]').textContent =
        overall.done === 0 ? accountSite.start_label : next ? `${accountSite.continue_label}: ${stripBrackets(next.title)}` : toCertificate ? 'Получить сертификат' : 'Пройти заново';
    }
    // Всё пройдено — вторая кнопка открывает меню курса: первый урок с раскрытым списком уроков (scripts/sidebar.js)
    if (menuBtn && I.lessons.length) {
      menuBtn.href = I.url(I.lessons[0].slug) + '#menu';
      menuBtn.hidden = Boolean(next);
    }

    modulesEl.innerHTML = I.site.modules.map((module, i) => {
      const stats = I.progress.moduleStats(module);
      const nextInModule = I.progress.next(module) || module.lessons[0];
      const quiz = module.lessons.find(l => l.type === 'quiz');
      const quizResult = quiz && I.progress.quizResult(quiz.slug);
      const badge = !quiz ? '' : quizResult
        ? `<span class="badge${quizResult.passed ? ' badge--done' : ''}">Тест: ${quizResult.score}/${quizResult.total}</span>`
        : '<span class="badge">Тест не пройден</span>';

      // Полоска из сегментов: урок — сегмент, тест — сегмент с ромбом
      const steps = module.lessons.map((lesson, k) => {
        const isDone = I.progress.isDone(lesson.slug);
        const cls = (isDone ? ' is-done' : '') + (lesson.type === 'quiz' ? ' is-quiz' : '') + (next && lesson.slug === next.slug ? ' is-next' : '');
        return `<span class="module-step${cls}" style="--k:${k}" title="${stripBrackets(lesson.title)}${isDone ? ' — пройдено' : ''}"></span>`;
      }).join('');
      const current = next && next.module === module;
      // Закрытый модуль: откроется после теста предыдущего (ссылку и замок оформляет scripts/lock.js)
      const locked = I.progress.isModuleLocked(module);
      const meta = locked
        ? `<span class="module-lock-note">${I.icon('lock')} Откроется после модуля «${I.site.modules[i - 1].title}»</span>`
        : `<span>${stats.done} из ${stats.total} пройдено</span>${badge}`;

      return `
        <a class="module-card${stats.done === stats.total ? ' is-complete' : ''}${current ? ' is-current' : ''}${locked ? ' is-locked' : ''}" href="${I.url(nextInModule.slug)}" data-spot>
          <div class="module-top"><div class="module-num">${String(i + 1).padStart(2, '0')}</div><h3>${module.title}</h3><span class="module-go">${I.icon(locked ? 'lock' : 'arrow-right')}</span></div>
          <p>${module.description || ''}</p>
          <div class="module-meta">${meta}</div>
          <div class="module-steps" aria-hidden="true">${steps}</div>
        </a>`;
    }).join('');

    if (referenceEl) {
      referenceEl.innerHTML = I.reference
        .map(page => `<li><a href="${I.url(page.slug)}">${I.icon(page.icon)}${page.title}</a></li>`)
        .join('');
    }

    if (toolsEl) {
      if (toolsCard) toolsCard.hidden = !I.tools.length;
      toolsEl.innerHTML = I.tools.map(tool => `
        <li><a class="tool-tile" href="${I.url(tool.slug)}">
          <span class="tool-icon">${I.icon(tool.icon || 'zap')}</span>
          <span class="tool-text"><b>${tool.title}</b>${tool.description ? `<small>${tool.description}</small>` : ''}</span>
          <span class="tool-go">${I.icon('arrow-right')}</span>
        </a></li>`).join('');
      updateToolsOverflow();
    }

    if (testsEl) {
      if (testsCard) testsCard.hidden = !quizzes.length;
      testsEl.innerHTML = quizzes.map(test => {
        const r = I.progress.quizResult(test.slug);
        const badge = I.progress.isLocked(test.slug)
          ? `<span class="badge">${I.icon('lock')} закрыт</span>`
          : r
            ? `<span class="badge${r.passed ? ' badge--done' : ''}">${r.score}/${r.total}</span>`
            : '<span class="badge">не пройден</span>';
        return `<li><a href="${I.url(test.slug)}">${I.icon('list-checks')}<span>${stripBrackets(test.module.title)}</span>${badge}</a></li>`;
      }).join('');
      showTests();
    }
  }

  // Инструментов больше, чем влезает в строку, — лента листается вбок, края мягко затухают
  function updateToolsOverflow() {
    if (!toolsEl) return;
    const max = toolsEl.scrollWidth - toolsEl.clientWidth;
    toolsEl.classList.toggle('fade-start', toolsEl.scrollLeft > 4);
    toolsEl.classList.toggle('fade-end', max - toolsEl.scrollLeft > 4);
  }
  if (toolsEl) {
    toolsEl.addEventListener('scroll', updateToolsOverflow, { passive: true });
    window.addEventListener('resize', updateToolsOverflow);
  }

  // «[Алгоритм поиска]» → «Алгоритм поиска» — заготовочные скобки на кнопке смотрятся странно
  function stripBrackets(text) {
    return text.replace(/^\[|\]$/g, '');
  }

  // Окно подтверждения и уведомление — тексты в SITE.messages (scripts/site-data.js)
  if (resetBtn) resetBtn.addEventListener('click', () => {
    I.confirm(I.message('resetProgress')).then(ok => {
      if (!ok) return;
      I.progress.reset();
      I.toast(I.message('progressReset'));
    });
  });

  render();
  document.addEventListener('imperial:progress', render);

  // ---------- Время на обучение ----------
  // Оценки в каталоге позволяют не скачивать весь курс при каждом входе.
  const timeEl = document.querySelector('[data-hub-time]');
  const timeLeftEl = document.querySelector('[data-hub-time-left]');
  const DEFAULT_MINUTES = 5;
  const minutes = new Map(I.lessons.map(l => [l.slug, l.minutes || DEFAULT_MINUTES]));
  let timeShown = 0;

  const sumMinutes = list => list.reduce((sum, l) => sum + minutes.get(l.slug), 0);

  // До часа — минуты, дальше — часы с точностью до получаса
  function duration(min) {
    if (min < 60) return { value: min, decimals: 0, unit: plural(min, ['минута', 'минуты', 'минут']), short: 'мин' };
    const hours = Math.round(min / 30) / 2;
    const decimals = hours % 1 ? 1 : 0;
    return { value: hours, decimals, unit: decimals ? 'часа' : plural(hours, ['час', 'часа', 'часов']), short: 'ч' };
  }

  const formatNumber = (value, decimals) =>
    value.toLocaleString('ru-RU', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

  function renderTimeLeft() {
    if (!timeLeftEl) return;
    const left = I.lessons.filter(l => !I.progress.isDone(l.slug));
    const overall = I.progress.overall();
    timeLeftEl.hidden = !left.length || overall.done === 0;
    if (timeLeftEl.hidden) return;
    const d = duration(sumMinutes(left));
    timeLeftEl.textContent = `До конца обучения ≈ ${formatNumber(d.value, d.decimals)} ${d.short}`;
  }

  function renderTime() {
    renderTimeLeft();
    if (!timeEl) return;
    const d = duration(sumMinutes(I.lessons));
    const num = timeEl.querySelector('b');
    timeEl.querySelector('span').textContent = `${d.unit} на всё обучение`;
    const from = timeShown;
    timeShown = d.value;
    if (reduceMotion.matches || from === d.value) {
      num.textContent = '≈ ' + formatNumber(d.value, d.decimals);
      return;
    }
    // Как у остальных цифр главного экрана (counter.js)
    const start = performance.now();
    function frame(now) {
      const t = Math.min((now - start) / 1400, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      num.textContent = '≈ ' + formatNumber(from + (d.value - from) * eased, d.decimals);
      if (t < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  renderTime();
  document.addEventListener('imperial:progress', renderTimeLeft);

  // ---------- Совет дня ----------
  const tipEl = document.querySelector('[data-hub-tip]');
  const tipNext = document.querySelector('[data-hub-tip-next]');
  const tips = [...document.querySelectorAll('[data-hub-tips] li')].map(li => li.textContent.trim());
  if (tipEl && tips.length) {
    const day = Math.floor(Date.now() / 86400000);
    let tipIndex = day % tips.length;
    tipEl.textContent = tips[tipIndex];

    if (tipNext && tips.length > 1) {
      tipNext.hidden = false;
      tipNext.addEventListener('click', () => {
        tipIndex = (tipIndex + 1) % tips.length;
        if (reduceMotion.matches) {
          tipEl.textContent = tips[tipIndex];
          return;
        }
        tipEl.getAnimations().forEach(a => a.finish());
        const opts = { duration: 180, easing: 'ease-in' };
        tipEl.animate({ opacity: [1, 0], transform: ['none', 'translateY(-8px)'] }, opts).finished.then(() => {
          tipEl.textContent = tips[tipIndex];
          tipEl.animate({ opacity: [0, 1], transform: ['translateY(8px)', 'none'] }, { duration: 260, easing: 'cubic-bezier(.22, .61, .36, 1)' });
        });
      });
    }
  }

  // ---------- Подсветка карточек за курсором (только мышь) ----------
  if (matchMedia('(hover: hover)').matches) {
    let frame = 0;
    document.addEventListener('pointermove', e => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const card = e.target.closest && e.target.closest('[data-spot]');
        if (!card) return;
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mx', (e.clientX - rect.left) + 'px');
        card.style.setProperty('--my', (e.clientY - rect.top) + 'px');
      });
    }, { passive: true });
  }
})();
