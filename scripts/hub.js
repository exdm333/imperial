// The same course order and permissions power the main list, quizzes and sidebar.
(() => {
  const I = window.Imperial;
  if (!I) return;
  const $ = sel => document.querySelector(sel);
  const esc = I.escapeHtml;
  const icon = key => '<i aria-hidden="true" data-lucide="' + key + '"></i>';
  const modules = $('[data-hub-modules]');
  const tests = $('[data-hub-tests]');
  const expand = $('[data-expand]');
  const motion = ImperialUI.motion;
  // Only the two panes change height. Keep the tab bar and its keyboard focus in place.
  const panes = document.createElement('div');
  if (modules && tests && modules.parentNode === tests.parentNode) {
    modules.before(panes);
    panes.append(modules, tests);
  }
  const quizzes = I.lessons.filter(item => item.type === 'quiz');
  const words = (n, one, few, many) => {
    const digit = n % 10;
    return n % 100 >= 11 && n % 100 <= 14 ? many : digit === 1 ? one : digit >= 2 && digit <= 4 ? few : many;
  };
  const time = minutes => minutes < 60 ? minutes + ' мин' :
    Math.floor(minutes / 60) + ' ч' + (minutes % 60 ? ' ' + minutes % 60 + ' мин' : '');
  const duration = lessons => time(lessons.reduce((sum, item) => sum + (item.minutes || 5), 0));

  for (const card of document.querySelectorAll('.work-tool')) {
    const page = [...I.reference, ...I.tools].find(item => card.href === I.url(item.slug));
    if (page) card.querySelector('h3').textContent = page.title;
  }

  const meter = $('.step-meter');
  const track = $('.meter-track');
  const digits = $('[data-hub-progress-text] span');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  // Divisions mark actual module boundaries, even when lengths differ.
  let lessons = 0;
  for (const module of I.site.modules.slice(0, -1)) {
    lessons += module.lessons.length;
    const tick = document.createElement('span');
    tick.className = 'meter-tick';
    tick.style.left = lessons / I.lessons.length * 100 + '%';
    track.append(tick);
  }

  let shown = 0, target = 0, frame;
  function paint(value) {
    shown = value;
    meter.style.setProperty('--fraction', value);
    meter.classList.toggle('is-complete', value === 1);
    const text = String(Math.round(value * 100));
    if (digits.textContent !== text) digits.textContent = text;
  }

  // Start at the current position if progress changes while the parcel is moving.
  function animate() {
    cancelAnimationFrame(frame);
    if (reduced.matches || document.hidden || target === shown) return paint(target);
    if (!meter.classList.contains('is-visible')) return;
    const start = performance.now(), from = shown;
    const duration = 580 + 920 * Math.sqrt(Math.abs(target - from));
    function advance(now) {
      const t = Math.max(0, (now - start) / duration);
      if (t >= 1) return paint(target);
      const eased = 1 - (1 + 3 * t) * (1 - t) ** 3;
      paint(from + (target - from) * eased);
      frame = requestAnimationFrame(advance);
    }
    frame = requestAnimationFrame(advance);
  }
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      meter.classList.add('is-visible');
      animate();
    });
    observer.observe(meter);
  } else meter.classList.add('is-visible');
  reduced.addEventListener('change', animate);

  function renderProgress(next) {
    const {done, total, percent} = I.progress.overall();
    meter.setAttribute('aria-valuenow', percent);
    meter.setAttribute('aria-valuetext', percent + '%, пройдено ' + done + ' из ' + total);
    const ratio = total ? done / total : 0;
    if (ratio !== target) {
      target = ratio;
      animate();
    }
    $('[data-hub-count]').textContent = 'Пройдено ' + done + ' из ' + total;
    $('[data-hub-time-left]').textContent = next ?
      (done ? 'Осталось ' : 'Весь курс · ') + duration(I.lessons.slice(done)) : 'Курс завершён';
    const stats = {
      modules: I.site.modules.filter(m => I.progress.moduleStats(m).percent === 100).length,
      tests: quizzes.filter(l => I.progress.isDone(l.slug)).length,
    };
    const totalByKind = {modules: I.site.modules.length, lessons: total - quizzes.length, tests: quizzes.length};
    stats.lessons = done - stats.tests;
    for (const [kind, count] of Object.entries(stats)) {
      $('[data-total=' + kind + ']').innerHTML = count + '<span> / ' + totalByKind[kind] + '</span>';
    }
    const button = $('[data-hub-continue]');
    button.href = next ? I.url(next.slug) : I.certificateUrl;
    button.querySelector('[data-label]').textContent = !done ? accountSite.start_label :
      next ? accountSite.continue_label : 'Получить сертификат';
    $('[data-next-type]').textContent = next ? accountSite.site_badge : 'Курс завершён';
    $('[data-hub-next-title]').textContent = next ? next.title : 'Сертификат готов';
    $('[data-next-info]').innerHTML = next
      ? '<span>Модуль ' + (next.moduleIndex + 1) + ' · ' + esc(next.module.title) + '</span>' +
        '<span>' + icon('clock-3') + time(next.minutes || 5) + '</span>'
      : 'Все уроки и тесты пройдены';
  }

  function lessonLink(lesson, current, showModule = false) {
    const done = I.progress.isDone(lesson.slug);
    const locked = I.progress.isLocked(lesson.slug);
    const quiz = lesson.type === 'quiz';
    const result = quiz && I.progress.quizResult(lesson.slug);
    const score = result ? esc(result.score + '/' + result.total) : '';
    const title = showModule ? lesson.module.title : lesson.title;
    const state = done ? 'done' : current ? 'current' : '';
    return `<li><a class="step-link ${state}" href="${I.url(lesson.slug)}">
      ${icon(quiz ? 'list-checks' : 'file-text')}<span>${esc(title)}</span>
      <small>${score || time(lesson.minutes || 5)}</small>
      ${icon(done ? 'circle-check' : locked ? 'lock' : 'arrow-right')}</a></li>`;
  }

  function moduleRow(module, index, next) {
    const stats = I.progress.moduleStats(module);
    const current = next?.module === module;
    const done = stats.done === stats.total;
    const count = module.lessons.length;
    return `<details id="module-${esc(module.id)}" class="course-module${current ? ' current' : ''}" ${current ? 'open' : ''}>
      <summary>
        <span class="module-index">${String(index + 1).padStart(2, '0')}</span>
        <span class="module-info"><b>${esc(module.title)}</b>
          <small>${count} ${words(count, 'занятие', 'занятия', 'занятий')} · ${duration(module.lessons)}</small>
        </span>
        <span class="module-status" ${current ? 'data-slot="badge"' : ''}>${current ? 'Сейчас' : icon(done ? 'check' : 'lock')}</span>
        ${icon('chevron-down')}
      </summary>
      ${module.description && module.lessons.length > 1 ? '<p>' + esc(module.description) + '</p>' : ''}
      <ol>${module.lessons.map(l => lessonLink(l, l.slug === next?.slug)).join('')}</ol>
    </details>`;
  }

  function updateExpand() {
    if (!expand) return;
    const open = !modules.querySelector('details:not([open])');
    expand.textContent = open ? 'Свернуть все' : 'Развернуть все';
    expand.setAttribute('aria-expanded', open);
  }
  function render() {
    const next = I.progress.next();
    renderProgress(next);
    if (modules) {
      modules.innerHTML = I.site.modules.map((m, i) => moduleRow(m, i, next)).join('');
      updateExpand();
      I.decorateLocks(modules);
    }
    if (tests) {
      tests.innerHTML = quizzes.map(l => lessonLink(l, l.slug === next?.slug, true)).join('');
      I.decorateLocks(tests);
    }
    // Session setup also renders icons at DOMContentLoaded if Lucide is still loading.
    window.lucide?.createIcons();
  }

  for (const [selector, list] of [['[data-hub-reference]', I.reference], ['[data-hub-tools]', I.tools]]) {
    const target = $(selector);
    if (!target) continue;
    // Older, edited CMS pages have lists without navigation anchors.
    const anchor = list === I.reference ? 'quick' : 'tools';
    if (!document.getElementById(anchor)) (target.closest('.path-card,.tools-strip') || target).id = anchor;
    target.innerHTML = list.map(item => `<li><a href="${I.url(item.slug)}">
        ${I.icon(item.icon)}<span>${esc(item.title)}</span>${icon('chevron-right')}</a></li>`).join('');
  }
  document.querySelectorAll('.course-switch button').forEach(button => {
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') === 'true') return;
      const active = document.getElementById(button.getAttribute('aria-controls'));
      motion.resize(panes, () => {
        for (const tab of button.parentElement.querySelectorAll('button')) {
          tab.setAttribute('aria-pressed', tab === button);
          const pane = document.getElementById(tab.getAttribute('aria-controls'));
          if (pane) pane.hidden = tab !== button;
        }
        if (expand) expand.hidden = modules.hidden;
      });
      motion.enter(active);
    });
  });
  if (expand && modules) {
    modules.addEventListener('toggle', updateExpand, true);
    expand.onclick = () => {
      const open = !!modules.querySelector('details:not([open])');
      for (const row of modules.children) row.open = open;
      updateExpand();
    };
  }
  $('[data-progress-reset]')?.addEventListener('click', async () => {
    if (!await I.confirm(I.message('resetProgress'))) return;
    I.progress.reset();
    I.toast(I.message('progressReset'));
  });
  const tips = [...document.querySelectorAll('[data-hub-tips] li')];
  const tip = $('[data-hub-tip]');
  const nextTip = $('[data-hub-tip-next]');
  if (tip && tips.length) {
    let i = Math.floor(Date.now() / 86400000) % tips.length;
    tip.textContent = tips[i].textContent;
    if (nextTip && tips.length > 1) {
      nextTip.hidden = false;
      nextTip.onclick = () => {
        i = (i + 1) % tips.length;
        motion.swap(tip, () => { tip.textContent = tips[i].textContent; });
      };
    }
  }
  render();
  function openModule() {
    if (!location.hash.startsWith('#module-')) return;
    const row = document.getElementById(location.hash.slice(1));
    if (!row?.matches('details.course-module')) return;
    document.querySelector('[aria-controls="hub-modules"]')?.click();
    row.open = true;
    row.scrollIntoView({block:'start'});
  }
  openModule();
  window.addEventListener('hashchange', openModule);
  document.addEventListener('imperial:progress', render);
})();

// Short practice at the counter is available even before the first lesson.
(() => {
  const panel = document.querySelector('#practice');
  if (!panel) return;
  const cases = Imperial.site.practice;
  if (!cases.length) {
    panel.hidden = true;
    document.querySelector('.workbench-heading a').hidden = true;
    return;
  }
  const answers = panel.querySelector('[data-practice-answers]');
  const hint = panel.querySelector('[data-practice-hint]');
  const next = panel.querySelector('[data-practice-next]');
  let index = 0;
  function show() {
    const item = cases[index];
    panel.querySelector('[data-practice-count]').textContent = (index + 1) + ' / ' + cases.length;
    panel.querySelector('[data-practice-quote]').textContent = '«' + item.quote + '»';
    hint.hidden = next.hidden = true;
    answers.replaceChildren(...item.replies.map((reply, i) => {
      const button = ImperialUI.slot('button', 'button');
      button.type = 'button';
      button.dataset.variant = 'outline';
      const number = document.createElement('span');
      number.textContent = i + 1;
      button.append(number, reply);
      button.onclick = () => {
        if (!hint.hidden) return;
        const correct = i + 1 === item.answer;
        ImperialUI.motion.resize(panel.querySelector('.practice-card'), () => {
          for (const [j, option] of [...answers.children].entries()) {
            option.setAttribute('aria-disabled', 'true');
            if (j + 1 === item.answer || j === i) {
              option.className = j + 1 === item.answer ? 'correct' : 'incorrect';
              option.append(lucide.icon(j + 1 === item.answer ? 'check' : 'x'));
            }
          }
          ImperialUI.alert(hint, {
            title:correct ? 'Верно' : 'Подходит вариант № ' + item.answer,
            type:correct ? 'success' : 'info', text:item.why,
          });
          next.hidden = false;
        });
      };
      return button;
    }));
  }
  next.onclick = () => {
    index = (index + 1) % cases.length;
    ImperialUI.motion.swap(panel.querySelector('.practice-card'), show);
    panel.querySelector('h2').focus();
  };
  show();
})();
