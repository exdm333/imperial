// «Назад / Далее» под текстом урока и нижняя панель на телефоне.
// В игровых уроках прогресс засчитывает mission.js после последнего задания.
(function () {
  const I = window.Imperial;
  if (!I || !I.current) return;

  const page = I.current;
  const game = document.body.hasAttribute('data-mission');
  const list = page.reference
    ? I.reference
    : page.tool
      ? I.tools
      : I.lessons;
  const i = list.findIndex(p => p.slug === page.slug);
  const prev = list[i - 1] || null;
  const next = list[i + 1] || null;
  const countsAsLesson = !page.reference && !page.tool && page.type !== 'quiz';

  // ---------- Под текстом ----------
  // «Далее» на закрытый урок — с замком и подсказкой, что его откроет; открылся — короткая вспышка
  const pager = document.querySelector('.pager');
  let nextWasLocked = null;
  function pagerHtml() {
    let html = '';
    if (prev) html += `<a class="pager-link pager-link--prev" href="${I.url(prev.slug)}"><small>${I.icon('arrow-left')} Назад</small><b>${prev.title}</b></a>`;
    if (next) {
      const locked = I.progress.isLocked(next.slug);
      const opened = nextWasLocked && !locked;
      nextWasLocked = locked;
      const why = page.type === 'quiz' ? 'Откроется, когда сдадите тест' : game ? 'Завершите игру' : 'Откроется, когда дочитаете урок';
      html += `<a class="pager-link pager-link--next${opened ? ' is-unlocked' : ''}" href="${I.url(next.slug)}">
        <small>${locked ? `${I.icon('lock')} ${why}` : `${opened ? I.icon('lock-open') : ''} Далее ${I.icon('arrow-right')}`}</small><b>${next.title}</b></a>`;
    } else {
      html += `<a class="pager-link pager-link--next" href="${I.home}"><small>${page.reference || page.tool ? 'Готово' : 'Обучение завершено'} ${I.icon('arrow-right')}</small><b>На главную</b></a>`;
    }
    if (countsAsLesson) html += '<div class="pager-status" aria-live="polite"></div>';
    return html;
  }
  if (pager) {
    // На закрытой странице свой экран с кнопкой «Продолжить» (scripts/lock.js)
    if (I.locked) pager.hidden = true;
    else pager.innerHTML = pagerHtml();
  }

  let status = pager && pager.querySelector('.pager-status');
  function updateStatus() {
    if (!status) return;
    const done = I.progress.isDone(page.slug);
    status.classList.toggle('is-done', done);
    status.innerHTML = done ? `${I.icon('check')} Урок пройден` : game ? 'Завершите все этапы игры, чтобы пройти урок' : 'Дочитайте до конца, чтобы урок засчитался';
  }
  updateStatus();
  document.addEventListener('imperial:progress', () => {
    if (pager && !I.locked) {
      pager.innerHTML = pagerHtml();
      status = pager.querySelector('.pager-status');
      if (I.decorateLocks) I.decorateLocks(pager);
    }
    updateStatus();
  });

  // Урок дочитан, когда блок «Назад / Далее» показался на экране
  if (!game && countsAsLesson && pager && !I.locked && !I.progress.isDone(page.slug)) {
    const checkRead = () => {
      if (pager.getBoundingClientRect().top > window.innerHeight * 0.85) return;
      I.progress.markDone(page.slug);
      window.removeEventListener('scroll', checkRead);
      window.removeEventListener('resize', checkRead);
    };
    window.addEventListener('scroll', checkRead, { passive: true });
    window.addEventListener('resize', checkRead);
    // Короткий урок помещается на экран целиком — прокрутки не будет, проверяем сразу
    if (document.readyState === 'complete') checkRead();
    else window.addEventListener('load', checkRead, { once: true });
  }

  // ---------- Нижняя панель (видна на телефоне/планшете, см. styles/docs.css) ----------
  const arrow = d => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  const LEFT = 'M15 18l-6-6 6-6';
  const RIGHT = 'M9 18l6-6-6-6';

  const group = page.reference
    ? I.reference
    : page.tool
      ? I.tools
      : I.lessons.filter(l => l.module === page.module);
  const position = group.findIndex(p => p.slug === page.slug) + 1;
  const title = page.reference
    ? I.site.reference.title 
    : page.tool
      ? I.site.tools.title
      : `${page.moduleIndex + 1}. ${page.module.title}`;

  function barHtml() {
    const percent = page.reference || page.tool
      ? Math.round(position / group.length * 100)
      : I.progress.moduleStats(page.module).percent;
    return `
      ${prev ? `<a class="icon-btn" href="${I.url(prev.slug)}" aria-label="Назад: ${I.escapeHtml(prev.title)}">${arrow(LEFT)}</a>`
             : `<span class="icon-btn is-disabled" aria-hidden="true">${arrow(LEFT)}</span>`}
      <div class="bottombar-center">
        <div class="bottombar-title">${title}</div>
        <div class="bottombar-meta">${position} из ${group.length}</div>
        <div class="progress"><div class="progress-fill" style="width:${percent}%"></div></div>
      </div>
      ${next ? `<a class="icon-btn" href="${I.url(next.slug)}" aria-label="Далее: ${I.escapeHtml(next.title)}">${arrow(RIGHT)}</a>`
             : `<a class="icon-btn" href="${I.home}" aria-label="На главную">${arrow(RIGHT)}</a>`}`;
  }

  const bar = document.createElement('nav');
  bar.className = 'bottombar';
  bar.setAttribute('aria-label', 'Навигация по урокам');
  bar.innerHTML = barHtml();
  document.body.appendChild(bar);
  document.addEventListener('imperial:progress', () => { bar.innerHTML = barHtml(); });

  // Прячется при прокрутке вниз (больше места для текста), появляется при прокрутке вверх
  let lastY = window.scrollY;
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    if (Math.abs(y - lastY) < 8) return;
    const nearBottom = window.innerHeight + y >= document.documentElement.scrollHeight - 120;
    bar.classList.toggle('is-hidden', y > lastY && y > 160 && !nearBottom);
    lastY = y;
  }, { passive: true });
})();
