// Игровой урок. Сценарий загружается по data-mission, конспект остаётся обычным HTML.
(function () {
  const I = window.Imperial;
  if (!I || I.locked) return;
  const { current: page, icon, progress } = I;
  const story = I.missions?.[page?.slug];
  const article = document.querySelector('.doc-content');
  if (!story?.steps.length) {
    // Даже при недоступном файле сценария можно прочитать инструкцию.
    const warning = document.createElement('p');
    warning.className = 'callout';
    warning.textContent = 'Игра не загрузилась. Обновите страницу с доступом к сети, чтобы пройти урок.';
    article.prepend(warning);
    return;
  }

  const { steps } = story;
  const total = steps.length;
  const key = 'imperial-mission:' + page.slug;
  const next = I.lessons[I.lessons.findIndex(l => l.slug === page.slug) + 1];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const text = s => I.escapeHtml(s.replace(/\{(arrival|opening|returns)\}/g, (_, k) => I.site.shift[k]));
  const asset = name => I.root + 'assets/missions/' + name + '.webp';
  const picture = document.body.dataset.scene;
  const modes = {
    choice: ['target', 'Выбор действия'],
    order: ['list-ordered', 'Порядок действий'],
    match: ['layers', 'Поиск пар'],
    inspect: ['list-checks', 'Проверка'],
    chat: ['messages-square', 'Диалог'],
    shelf: ['scan-line', 'Поиск по номеру'],
  };

  // В results хранится награда за каждый решённый этап. Текущая ошибка переживает перезагрузку.
  function resume() {
    try {
      const state = JSON.parse(localStorage.getItem(key));
      if (state?.size === total && Array.isArray(state.results) &&
          state.results.every(r => r === 5 || r === 10) &&
          (state.results.length < total || (state.results.length === total && progress.isDone(page.slug)))) return state;
    } catch { /* Хранилище отключено или повреждено. */ }
    return { size: total, results: [], missed: false };
  }
  let state = resume();
  const score = () => state.results.reduce((sum, n) => sum + n, 0);
  const points = n => `${n} баллов`;
  function save() {
    try { localStorage.setItem(key, JSON.stringify(state)); } catch { /* Игра работает и без хранилища. */ }
  }

  const root = document.createElement('section');
  root.id = 'mission';
  root.setAttribute('aria-label', 'Игровой урок');
  root.innerHTML = `
    <div class="mission-nav">
      <div class="mission-path">
        <a href="${I.home}" aria-label="На главную">${icon('graduation')}</a>
        <span class="mission-module">${text(page.module.title)}</span>
        ${icon('chevron-right')}<span>${text(page.title)}</span>
      </div>
      <button type="button" class="mission-switch" data-notes>${icon('book-open')}Конспект</button>
    </div>
    <div class="mission-layout">
      <div class="mission-scene">
        <div class="mission-art" aria-hidden="true">
          <svg viewBox="0 0 480 340" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M37 226C-28 141 104 138 165 82S384 5 428 82S490 254 352 256S174 332 37 226Z"/>
            <g fill="currentColor" stroke="none">
              <circle cx="37" cy="226" r="4"/><circle cx="428" cy="82" r="4"/>
              <circle class="beacon" cx="428" cy="82" r="9" opacity=".25"/>
            </g>
          </svg>
          <img width="850" height="680" src="${asset(picture)}" alt="" decoding="async">
        </div>
        <div class="mission-intro">
          <div class="mission-overline">Модуль ${String(page.moduleIndex + 1).padStart(2, '0')}<i></i>Урок ${page.index + 1}</div>
          <h1>${text(story.title)}</h1>
          <p>${text(story.brief)}</p>
        </div>
      </div>
      <div class="mission-panel">
        <div class="mission-status">
          <div class="mission-counter"></div>
          <div class="mission-award">${icon('trophy')}<span data-score></span></div>
        </div>
        <div class="mission-rail" aria-hidden="true">${steps.map(() => '<i></i>').join('')}</div>
        <div class="mission-stage"></div>
      </div>
    </div>`;
  article.before(root);
  const stage = root.querySelector('.mission-stage');
  const panel = root.querySelector('.mission-panel');
  const art = root.querySelector('.mission-art img');
  const notesButton = root.querySelector('[data-notes]');
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'mission-switch';
  back.dataset.play = '';
  back.innerHTML = icon('gamepad-2') + 'К игре';
  document.querySelector('.topbar-actions').prepend(back);
  const body = document.body;

  // Переключение не пересоздаёт игру. Поисковые ссылки на заголовки открывают конспект.
  function switchView(notes) {
    body.classList.toggle('is-playing', !notes);
    body.classList.toggle('is-reading', notes);
    root.hidden = notes;
    back.hidden = !notes;
    if (notes) {
      let target;
      try { target = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch { /* Некорректная ссылка */ }
      if (target && article.contains(target)) {
        target.scrollIntoView({ behavior: 'instant' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function changeView(notes) {
    if (notes === root.hidden) return;
    history.replaceState(history.state, '', location.pathname + location.search + (notes ? '#notes' : ''));
    switchView(notes);
    (notes ? back : notesButton).focus({ preventScroll: true });
  }
  I.showNotes = () => changeView(true);
  notesButton.addEventListener('click', I.showNotes);
  back.addEventListener('click', () => changeView(false));
  function followHash() {
    if (location.hash === '#content' && body.classList.contains('is-reading')) return;
    switchView(Boolean(location.hash && location.hash !== '#content' && location.hash !== '#menu'));
  }
  window.addEventListener('hashchange', followHash);
  followHash();

  function status(index) {
    root.querySelector('.mission-counter').textContent = index === total
      ? 'Итоги урока' : `Этап ${index + 1} из ${total}`;
    root.querySelector('[data-score]').textContent = points(score());
    root.querySelectorAll('.mission-rail i').forEach((el, i) => {
      el.className = i < state.results.length ? 'is-past' : i === index ? 'is-current' : '';
    });
  }

  function animate(el, frames, duration = 300) {
    if (el.animate && !reduced.matches) el.animate(frames, { duration, easing: 'cubic-bezier(.2,.8,.25,1)' });
  }

  function showStage(html, focus) {
    stage.innerHTML = html;
    const heading = stage.querySelector('h2');
    if (focus) {
      heading.focus({ preventScroll: true });
      // На маленьком экране не надо каждый раз проматывать вводную сцену.
      if (panel.getBoundingClientRect().top < 60) panel.scrollIntoView({ behavior: 'instant' });
    }
    animate(stage, [{ opacity: 0, transform: 'translateY(9px)' }, { opacity: 1, transform: 'none' }]);
  }

  function completed(focus) {
    status(total);
    art.src = asset('prize');
    root.classList.add('is-finished');
    stage.removeAttribute('data-stage');
    const correct = state.results.filter(v => v === 10).length;
    const review = steps.map((step, i) => `
      <details>
        <summary>${icon(state.results[i] === 10 ? 'check' : 'rotate-ccw')}${text(step.title)}${icon('chevron-down')}</summary>
        <p>${text(step.why)}</p>
      </details>`).join('');
    showStage(`
      <div class="mission-complete">
        <h2 tabindex="-1">Урок пройден</h2>
        <p>С первой попытки решено <b>${correct} из ${total}</b>. ${correct === total ? 'Вы справились без ошибок.' : 'Можно вернуться к любому разбору ниже.'}</p>
        <a class="btn btn--gold" href="${next ? I.url(next.slug) : I.certificateUrl}">
          ${next ? (next.type === 'quiz' ? 'Перейти к тесту' : 'Следующий урок') : 'Сертификат'}${icon('arrow-right')}
        </a>
        <div class="mission-review">${review}</div>
        <button type="button" class="mission-link" data-replay>${icon('rotate-ccw')}Сыграть ещё раз</button>
      </div>`, focus);
    stage.querySelector('[data-replay]').addEventListener('click', () => {
      state = { size: total, results: [], missed: false };
      save();
      root.classList.remove('is-finished');
      art.src = asset(picture);
      start(true);
    });
  }

  // Две колонки и линии соединений. Элементы остаются на месте до конца задания.
  function connect(board, selected) {
    const svg = board.querySelector('svg');
    if (!svg || !board.clientWidth) return;
    const origin = board.getBoundingClientRect();
    board.querySelectorAll('[data-left].is-hit').forEach(a => {
      const b = board.querySelector(`[data-right="${a.dataset.left}"]`);
      const left = a.getBoundingClientRect();
      const right = b.getBoundingClientRect();
      const x = left.right - origin.left, y = left.top + left.height / 2 - origin.top;
      const end = right.left - origin.left, y2 = right.top + right.height / 2 - origin.top;
      const mid = (x + end) / 2;
      let path = svg.querySelector(`[data-pair="${a.dataset.left}"]`);
      if (!path) {
        path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.dataset.pair = a.dataset.left;
        path.setAttribute('pathLength', '1');
        svg.append(path);
      }
      path.setAttribute('d', `M${x} ${y} C${mid} ${y} ${mid} ${y2} ${end} ${y2}`);
      if (selected === a || selected === b) {
        animate(path, [{ strokeDashoffset: selected === a ? 1 : -1 }, { strokeDashoffset: 0 }]);
      }
    });
  }
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => {
      const pairs = stage.querySelector('.mission-match');
      if (pairs) connect(pairs);
    }).observe(panel);
  }

  function buttons(step) {
    const { type, items } = step;
    const indices = items.map((_, i) => i);
    const order = I.shuffle(indices);
    if (type === 'match' || type === 'order') {
      if (order.every((n, i) => n === i)) order.push(order.shift());
    }
    if (type === 'match') {
      const column = (side, ids, k) => `<div>${ids.map(i =>
        `<button type="button" data-${side}="${i}" aria-pressed="false">${text(items[i][k])}</button>`).join('')}</div>`;
      return column('left', indices, 0) + '<svg aria-hidden="true"></svg>' + column('right', order, 1);
    }
    return order.map(i => {
      const marker = type === 'order' || type === 'inspect' ? '<span class="mission-mark" aria-hidden="true"></span>' :
        type === 'shelf' ? '' : icon(type === 'chat' ? 'messages-square' : 'arrow-right');
      const answer = `<button type="button" data-item="${i}">${marker}<span>${text(items[i])}</span></button>`;
      return type === 'shelf' ? `<div class="mission-bin">${icon(page.slug === 'intro' ? 'id-card' : 'package-open')}${answer}</div>` : answer;
    }).join('');
  }

  function start(focus = false) {
    const index = state.results.length;
    if (index === total) return completed(focus);
    const step = steps[index];
    const { type, items } = step;
    const [sign, label] = modes[type];
    const limit = type === 'inspect' ? step.count : (type === 'match' || type === 'order') ? items.length : 1;
    let hits = 0;
    let pair = null;
    status(index);
    stage.dataset.stage = index;
    const prompt = type === 'chat' ? `<div class="mission-speech">
        <b>${icon('user-round')}${text(step.speaker)}</b><p>${text(step.text)}</p></div>` :
      `<p class="mission-prompt">${text(step.text)}</p>`;
    const guide = {
      order: 'Нажимайте по порядку', inspect: 'Выберите подходящие варианты', match: 'Соедините пары по нажатию',
    }[type];
    showStage(`
      <div class="mission-mode">${icon(sign)}${label}</div>
      <h2 tabindex="-1">${text(step.title)}</h2>
      ${prompt}
      ${guide ? `<div class="mission-guide">${guide}<strong aria-live="polite"></strong></div>` : ''}
      <div class="mission-board mission-${type}">${buttons(step)}</div>
      <div class="mission-feedback" role="status"></div>
      <button class="mission-link" type="button" aria-expanded="false" aria-controls="mission-help" data-tip>${icon('lightbulb')}Подсказка</button>
      <p id="mission-help" hidden>${text(step.tip)}</p>
      <button type="button" class="btn btn--gold" data-continue hidden>${index + 1 === total ? 'К итогам урока' : 'Дальше'}${icon('arrow-right')}</button>`, focus);
    const board = stage.querySelector('.mission-board');
    if (type === 'shelf' && items.some(item => item.length > 4)) board.classList.add('long-code');
    const feedback = stage.querySelector('.mission-feedback');
    const help = stage.querySelector('#mission-help');
    const tip = stage.querySelector('[data-tip]');
    const more = stage.querySelector('[data-continue]');
    const count = stage.querySelector('.mission-guide strong');
    function counter() {
      if (count) count.textContent = `${hits} из ${limit}`;
    }
    counter();
    function reveal(el) {
      if (el.getBoundingClientRect().bottom > window.innerHeight - 14) {
        el.scrollIntoView({ block: 'nearest', behavior: reduced.matches ? 'instant' : 'smooth' });
      }
    }
    tip.addEventListener('click', () => {
      help.hidden = !help.hidden;
      tip.setAttribute('aria-expanded', !help.hidden);
      if (!help.hidden) reveal(help);
    });
    more.addEventListener('click', () => start(true));

    function wrong(btn, reason) {
      state.missed = true;
      save();
      btn.classList.add('is-miss');
      animate(btn, [{ transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'none' }], 195);
      feedback.className = 'mission-feedback is-wrong';
      feedback.innerHTML = icon('circle-alert') + `<div><b>Попробуйте ещё раз</b><p>${text(reason)}</p></div>`;
      reveal(feedback);
    }

    function success() {
      const earned = state.missed ? 5 : 10;
      state.results.push(earned);
      state.missed = false;
      save();
      if (state.results.length === total) progress.markDone(page.slug);
      status(index);
      animate(root.querySelector('.mission-award'), [{ transform: 'scale(1.09)' }, { transform: 'scale(1)' }]);
      board.querySelectorAll('button').forEach(b => { b.disabled = true; });
      feedback.className = 'mission-feedback is-right';
      feedback.innerHTML = icon('circle-check-big') + `<div><b>Верно! Вы получили ${points(earned)}</b><p>${text(step.why)}</p></div>`;
      tip.hidden = help.hidden = true;
      more.hidden = false;
      more.focus({ preventScroll: true });
      reveal(more);
    }

    function hit(btn) {
      btn.classList.add('is-hit');
      btn.disabled = true;
      const mark = btn.querySelector('.mission-mark');
      if (mark) mark.innerHTML = type === 'order' ? hits + 1 : icon('check');
    }

    // Действие сразу проверяется. Верная часть цепочки или пары сохраняется после ошибки.
    board.addEventListener('click', e => {
      const btn = e.target.closest('button');
      if (!btn || btn.disabled || state.results.length !== index) return;
      board.querySelectorAll('.is-miss').forEach(b => b.classList.remove('is-miss'));
      feedback.className = 'mission-feedback';
      feedback.replaceChildren();
      if (type === 'match') {
        const left = btn.hasAttribute('data-left');
        if (!pair || pair.hasAttribute('data-left') === left) {
          if (pair) pair.setAttribute('aria-pressed', false);
          pair = btn === pair ? null : btn;
          if (pair) pair.setAttribute('aria-pressed', true);
          return;
        }
        const first = pair;
        pair = null;
        first.setAttribute('aria-pressed', false);
        if ((left ? btn : first).dataset.left !== (left ? first : btn).dataset.right) {
          first.classList.add('is-miss');
          return wrong(btn, step.tip);
        }
        hit(first);
        hit(btn);
        connect(board, first);
      } else {
        const i = Number(btn.dataset.item);
        const right = type === 'order' ? i === hits : type === 'inspect' ? i < limit : i === 0;
        if (!right) return wrong(btn, step.errors?.[i - 1] || step.tip);
        hit(btn);
        if (type === 'order') {
          const nodes = [...board.children];
          const before = nodes.map(n => n.offsetTop);
          board.insertBefore(btn, nodes[hits]);
          nodes.forEach((node, j) => {
            const dy = before[j] - node.offsetTop;
            if (dy) animate(node, [{ transform: `translateY(${dy}px)` }, { transform: 'none' }]);
          });
        }
      }
      hits++;
      counter();
      if (hits === limit) success();
    });
  }
  start();
})();
