// Поиск по странице: поле над текстом урока или раздела справочника.
// Подсвечивает совпадения, стрелками (или Enter / Shift+Enter) листает их, раскрывает свёрнутые
// ответы FAQ и переворачивает карточки, если совпадение внутри. Ctrl+F (Cmd+F) ставит курсор в поле,
// повторное нажатие — обычный поиск браузера.
// Под полем — переход к общему поиску с тем же запросом: по модулю урока или по всему сайту.
// В тестах и инструментах не показывается, в словаре терминов — свой фильтр (glossary.js).
(function () {
  const I = window.Imperial;
  const article = document.querySelector('.doc-content');
  if (!I || !article || I.locked) return;
  const page = I.current;
  if (page && (page.tool || page.type === 'quiz')) return;
  if (article.querySelector('.glossary')) return;

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  // Где не ищем: служебные подписи, подсказки ответов и сам блок поиска
  const SKIP = '.find, .doc-eyebrow, .toc-inline, .heading-anchor, .chat-typing, .quick-check-explain, .flashcard-front small, script, style, svg';
  const where = page && page.reference ? 'в этом разделе' : 'в этом уроке';
  let hits = [];
  let current = -1;

  // ---------- Блок поиска ----------
  const box = document.createElement('div');
  box.className = 'find';
  box.setAttribute('role', 'search');
  box.innerHTML = `
    <div class="find-row">
      <label class="find-field">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
        <input class="find-input" type="search" placeholder="Найти ${where}" aria-label="Найти ${where}" autocomplete="off" spellcheck="false" enterkeyhint="search">
        <span class="find-count" aria-live="polite"></span>
        <kbd class="find-kbd">Ctrl F</kbd>
      </label>
      <div class="find-nav" data-slot="button-group" role="group" aria-label="Поиск по тексту">
        <button class="find-btn" data-slot="button" data-variant="outline" data-size="icon-sm" type="button" data-find="prev" aria-label="Предыдущее совпадение" disabled>${I.icon('arrow-up')}</button>
        <button class="find-btn" data-slot="button" data-variant="outline" data-size="icon-sm" type="button" data-find="next" aria-label="Следующее совпадение" disabled>${I.icon('arrow-down')}</button>
        <button class="find-btn" data-slot="button" data-variant="outline" data-size="icon-sm" type="button" data-find="clear" aria-label="Очистить поиск">${I.icon('x')}</button>
      </div>
    </div>
    <div class="find-more">
      <span>Искать «<b class="find-query"></b>»</span>
      ${page && page.module ? `<button type="button" class="find-link" data-slot="button" data-variant="link" data-size="xs" data-find-scope="${page.module.id}">в модуле «${I.escapeHtml(page.module.title)}»</button>` : ''}
      ${page && page.reference ? `<button type="button" class="find-link" data-slot="button" data-variant="link" data-size="xs" data-find-scope="reference">во всём справочнике</button>` : ''}
      <button type="button" class="find-link" data-slot="button" data-variant="link" data-size="xs" data-find-scope="">по всему сайту</button>
    </div>`;

  const anchor = article.querySelector(':scope > .lead') || article.querySelector(':scope > h1');
  if (anchor) anchor.after(box);
  else article.prepend(box);

  const input = box.querySelector('.find-input');
  const count = box.querySelector('.find-count');
  const queryEl = box.querySelector('.find-query');
  const prevBtn = box.querySelector('[data-find="prev"]');
  const nextBtn = box.querySelector('[data-find="next"]');

  // ---------- Совпадения ----------
  const normalize = s => s.toLowerCase().replace(/ё/g, 'е');
  const escapeRegExp = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Как в общем поиске: у длинных слов отрезаем окончание и подсвечиваем до конца слова
  function pattern(query) {
    const words = normalize(query).split(/[^a-zа-я0-9]+/).filter(Boolean);
    if (!words.length || query.trim().length < 2) return null;
    const parts = words
      .map(w => (w.length > 5 ? escapeRegExp(w.slice(0, -2)) + '[a-zа-я0-9]*' : escapeRegExp(w)))
      .sort((a, b) => b.length - a.length);
    return new RegExp(parts.join('|'), 'g');
  }

  function clear() {
    const parents = new Set();
    hits.forEach(mark => {
      if (!mark.parentNode) return;
      parents.add(mark.parentNode);
      mark.replaceWith(document.createTextNode(mark.textContent));
    });
    parents.forEach(p => p.normalize());
    hits = [];
    current = -1;
  }

  function highlight(re) {
    const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT, {
      acceptNode: node => (!node.nodeValue.trim() || node.parentElement.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);

    // toLowerCase и ё → е не меняют длину строки — позиции совпадений подходят и к исходному тексту
    nodes.forEach(node => {
      const text = node.nodeValue;
      const matches = [...normalize(text).matchAll(re)];
      if (!matches.length) return;
      const frag = document.createDocumentFragment();
      let last = 0;
      matches.forEach(m => {
        frag.append(text.slice(last, m.index));
        const mark = document.createElement('mark');
        mark.className = 'find-hit';
        mark.textContent = text.slice(m.index, m.index + m[0].length);
        frag.append(mark);
        hits.push(mark);
        last = m.index + m[0].length;
      });
      frag.append(text.slice(last));
      node.replaceWith(frag);
    });
  }

  function run() {
    const query = input.value.trim();
    clear();
    const re = pattern(query);
    if (re) highlight(re);

    ImperialUI.motion.resize(box, () => {
      box.classList.toggle('is-active', Boolean(query));
      box.classList.toggle('is-empty', Boolean(re) && !hits.length);
      queryEl.textContent = query;
    });
    pin();
    prevBtn.disabled = nextBtn.disabled = hits.length < 2;
    if (!query) count.textContent = '';
    else if (!re) count.textContent = 'ещё букву';
    else if (!hits.length) count.textContent = 'нет совпадений';
    if (hits.length) go(0);
  }

  // Совпадение могло оказаться в свёрнутом, ещё не появившемся или перевёрнутом блоке — показываем его
  function reveal(el) {
    for (let d = el.closest('details:not([open])'); d; d = d.parentElement.closest('details:not([open])')) d.open = true;
    for (let r = el.closest('[data-reveal], [data-stagger]'); r; r = r.parentElement.closest('[data-reveal], [data-stagger]')) r.classList.add('is-visible');
    const chat = el.closest('.chat');
    if (chat) chat.querySelectorAll('.chat-line').forEach(p => p.classList.add('is-shown'));
    const card = el.closest('.flashcard');
    if (card) {
      const back = Boolean(el.closest('.flashcard-back'));
      card.classList.toggle('is-flipped', back);
      card.setAttribute('aria-pressed', back);
    }
  }

  function go(i) {
    if (!hits.length) return;
    if (hits[current]) hits[current].classList.remove('is-current');
    current = (i + hits.length) % hits.length;
    const mark = hits[current];
    reveal(mark);
    mark.classList.add('is-current');
    count.textContent = `${current + 1} из ${hits.length}`;
    mark.scrollIntoView({ block: 'center', behavior: reduceMotion.matches ? 'auto' : 'smooth' });
  }

  // ---------- Управление ----------
  // Пока в поле курсор или есть запрос, блок прилипает под шапкой
  // (прилипающая полоса чек-листа на телефоне на это время отлипает, иначе они наложатся)
  const pin = () => {
    const pinned = document.activeElement === input || Boolean(input.value.trim());
    box.classList.toggle('is-pinned', pinned);
    article.classList.toggle('has-find-pinned', pinned);
  };
  input.addEventListener('focus', pin);
  input.addEventListener('blur', pin);

  let timer = null;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      run();
    }, 150);
  });

  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (timer) {
        clearTimeout(timer);
        timer = null;
        run();
      } else go(current + (e.shiftKey ? -1 : 1));
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (input.value) {
        input.value = '';
        run();
      } else input.blur();
    }
  });

  box.addEventListener('click', e => {
    const btn = e.target.closest('[data-find], [data-find-scope]');
    if (!btn) return;
    if (btn.dataset.find === 'prev') go(current - 1);
    else if (btn.dataset.find === 'next') go(current + 1);
    else if (btn.dataset.find === 'clear') {
      input.value = '';
      run();
      input.focus();
    } else if (I.openSearch) I.openSearch(btn.dataset.findScope, input.value.trim());
  });

  // Ctrl+F — в поле, не прокручивая страницу: блок сам прилипнет под шапкой
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.code !== 'KeyF' || e.shiftKey || e.altKey || document.activeElement === input) return;
    if (document.querySelector('.search-modal.is-open')) return;
    e.preventDefault();
    input.focus({ preventScroll: true });
    input.select();
  });
})();
