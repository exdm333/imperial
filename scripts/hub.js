// Главная: прогресс обучения, кнопка «Продолжить», карточки модулей, ссылки справочника.
// Всё строится из scripts/site-data.js — при добавлении урока главная обновится сама.
(function () {
  const I = window.Imperial;
  const modulesEl = document.querySelector('[data-hub-modules]');
  if (!I || !modulesEl) return;

  const fill = document.querySelector('[data-hub-progress-fill]');
  const percentEl = document.querySelector('[data-hub-progress-text]');
  const continueBtn = document.querySelector('[data-hub-continue]');
  const referenceEl = document.querySelector('[data-hub-reference]');
  const resetBtn = document.querySelector('[data-progress-reset]');

  function render() {
    const overall = I.progress.overall();
    const next = I.progress.next();

    if (fill) fill.style.width = overall.percent + '%';
    if (percentEl) percentEl.textContent = overall.percent + '%';

    if (continueBtn) {
      const target = next || I.lessons[0];
      continueBtn.href = I.url(target.slug);
      continueBtn.querySelector('[data-label]').textContent =
        overall.done === 0 ? 'Начать обучение' : next ? `Продолжить: ${stripBrackets(next.title)}` : 'Пройти заново';
    }

    modulesEl.innerHTML = I.site.modules.map((module, i) => {
      const stats = I.progress.moduleStats(module);
      const nextInModule = I.progress.next(module) || module.lessons[0];
      const quiz = module.lessons.find(l => l.type === 'quiz');
      const quizResult = quiz && I.progress.quizResult(quiz.slug);
      const badge = !quiz ? '' : quizResult
        ? `<span class="badge${quizResult.passed ? ' badge--done' : ''}">Тест: ${quizResult.score}/${quizResult.total}</span>`
        : '<span class="badge">Тест не пройден</span>';

      return `
        <a class="module-card${stats.done === stats.total ? ' is-complete' : ''}" href="${I.url(nextInModule.slug)}">
          <div class="module-num">${String(i + 1).padStart(2, '0')}</div>
          <h3>${module.title}</h3>
          <p>${module.description || ''}</p>
          <div class="module-meta"><span>${stats.done} из ${stats.total} пройдено</span>${badge}</div>
          <div class="progress"><div class="progress-fill" style="width:${stats.percent}%"></div></div>
        </a>`;
    }).join('');

    if (referenceEl) {
      referenceEl.innerHTML = I.reference
        .map(page => `<li><a href="${I.url(page.slug)}">${I.icon(page.icon)}${page.title}</a></li>`)
        .join('');
    }
  }

  // «[Алгоритм поиска]» → «Алгоритм поиска» — заготовочные скобки на кнопке смотрятся странно
  function stripBrackets(text) {
    return text.replace(/^\[|\]$/g, '');
  }

  if (resetBtn) resetBtn.addEventListener('click', () => {
    if (confirm('Сбросить прогресс обучения и результаты тестов на этом устройстве?')) I.progress.reset();
  });

  render();
  document.addEventListener('imperial:progress', render);
})();
