// Поиск по всем страницам. Открывается: Ctrl+K (Cmd+K на Mac), «/», кнопки с атрибутом data-search-open.
// На опубликованном сайте ищет по всему тексту уроков (страницы скачиваются при первом поиске,
// а при установленном приложении берутся из памяти телефона).
// При открытии файла с диска браузер не даёт читать другие страницы — тогда ищем по названиям и описаниям.
// Под полем — «где искать»: везде, в одном модуле, в справочнике или инструментах.
//   data-search-open="lost"            — открыть поиск сразу по модулю с id 'lost' (id — из site-data.js)
//   Imperial.openSearch('lost', 'ячейка') — то же из скрипта, с готовым запросом
(function () {
  const I = window.Imperial;
  if (!I) return;

  const canFetch = /^https?:$/.test(location.protocol);
  const MAX_RESULTS = 20;
  const index = new Map(); // slug → разделы статьи. Названия доступны сразу.
  let indexing = false;
  let results = [];
  let selected = 0;
  let opener = null;
  let scope = '';          // '' — везде, иначе id модуля, 'reference' или 'tools'

  // Группа страницы для «где искать»
  const groupOf = page => (page.reference ? 'reference' : page.tool ? 'tools' : page.module.id);
  const scopes = [{ id: '', title: 'Везде' }]
    .concat(I.site.modules.map(m => ({ id: m.id, title: m.title })))
    .concat({ id: 'reference', title: I.site.reference.title })
    .concat(I.tools.length ? { id: 'tools', title: I.site.tools.title } : []);
  const here = I.current ? groupOf(I.current) : null;
  const scopeTitle = id => (scopes.find(s => s.id === id) || scopes[0]).title;

  // ---------- Окно ----------
  const modal = document.createElement('div');
  modal.className = 'search-modal';
  modal.innerHTML = `
    <div class="search-box" role="dialog" aria-modal="true" aria-label="Поиск">
      <div class="search-field">
        <label data-slot="input-group">
          ${lucide.icon('search').outerHTML}
          <input class="search-input" type="search" data-slot="input-group-control" placeholder="Что ищем?" aria-label="Поиск по сайту" autocomplete="off" spellcheck="false" enterkeyhint="search">
        </label>
        <button class="search-close" data-slot="button" data-variant="ghost" data-size="sm" type="button">Отмена</button>
      </div>
      <div class="search-scopes" data-slot="toggle-group" role="group" aria-label="Где искать">
        ${scopes.map(s => `<button type="button" data-slot="toggle" class="search-scope${s.id === here ? ' is-here' : ''}" data-scope="${s.id}"${s.id === here ? ' title="Вы сейчас здесь"' : ''}>${I.escapeHtml(s.title)}</button>`).join('')}
      </div>
      <ul class="search-results" role="listbox"></ul>
      <div class="search-footer">
        <span class="keys"><kbd>${I.icon('arrow-up')}</kbd> <kbd>${I.icon('arrow-down')}</kbd> выбрать · <kbd>Enter</kbd> открыть · <kbd>Esc</kbd> закрыть</span>
        <span class="note">${canFetch ? '' : 'Сайт открыт с диска — ищу только по названиям'}</span>
      </div>
    </div>`;
  document.body.appendChild(modal);

  const input = modal.querySelector('.search-input');
  const list = modal.querySelector('.search-results');
  const scopeButtons = [...modal.querySelectorAll('.search-scope')];

  function setScope(id) {
    scope = scopes.some(s => s.id === id) ? id : '';
    scopeButtons.forEach(b => b.setAttribute('aria-pressed', b.dataset.scope === scope));
    input.setAttribute('aria-label', scope ? `Искать в разделе «${scopeTitle(scope)}»` : 'Поиск по сайту');
    const active = scopeButtons.find(b => b.dataset.scope === scope);
    if (active && modal.classList.contains('is-open')) active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  setScope('');

  function open(scopeId, query) {
    if (typeof query === 'string') input.value = query;
    if (modal.classList.contains('is-open')) {
      setScope(scopeId || '');
      return render(input.value);
    }
    opener = document.activeElement;
    modal.classList.add('is-open');
    setScope(scopeId || '');
    document.documentElement.style.overflow = 'hidden';
    input.focus(); // синхронно в обработчике нажатия — иначе на iPhone не откроется клавиатура
    input.select();
    render(input.value);
  }
  I.openSearch = open;

  function close() {
    modal.classList.remove('is-open');
    document.documentElement.style.overflow = '';
    opener?.focus({preventScroll:true});
  }

  document.addEventListener('click', e => {
    const trigger = e.target.closest('[data-search-open]');
    if (trigger) {
      e.preventDefault();
      open(trigger.dataset.searchOpen);
    }
  });
  modal.addEventListener('click', e => { if (e.target === modal) close(); });
  modal.querySelector('.search-close').addEventListener('click', close);
  modal.querySelector('.search-scopes').addEventListener('click', e => {
    const btn = e.target.closest('[data-scope]');
    if (!btn) return;
    setScope(btn.dataset.scope);
    input.focus();
    render(input.value);
  });
  // «Искать везде» под пустым результатом
  list.addEventListener('click', e => {
    if (!e.target.closest('[data-scope-all]')) return;
    setScope('');
    input.focus();
    render(input.value);
  });

  document.addEventListener('keydown', e => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
    // e.code — чтобы Ctrl+K работал и на русской раскладке (там e.key = «л»)
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') {
      e.preventDefault();
      modal.classList.contains('is-open') ? close() : open();
    } else if (e.key === '/' && !typing && !modal.classList.contains('is-open')) {
      e.preventDefault();
      open();
    }
  });

  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); select(selected + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); select(selected - 1); }
    else if (e.key === 'Enter' && results[selected]) { e.preventDefault(); close(); accountStorage.navigate(results[selected].url); }
  });

  let timer = null;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => render(input.value), 80);
  });

  // ---------- Индекс ----------
  function pathOf(page) {
    if (page.reference) return I.site.reference.title;
    if (page.tool) return I.site.tools.title;

    return `Модуль ${page.moduleIndex + 1} · ${page.module.title}`;
  }

  function basicEntry(page) {
    return { url: I.url(page.slug), path: pathOf(page), group: groupOf(page), title: page.title, heading: '', text: page.description || '' };
  }

  // Текст блока с пробелами между элементами (иначе соседние карточки слипаются),
  // без значков карточек и номеров фишек
  function textOf(el) {
    const parts = [];
    const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.parentElement.closest('.card-icon, .hack-num')) continue;
      const text = node.nodeValue.trim();
      if (text) parts.push(text);
    }
    return parts.join(' ');
  }

  // Делит статью на разделы по заголовкам h2/h3 — результат ведёт прямо к нужному месту
  function sectionsOf(page, doc) {
    const article = doc.querySelector('.doc-content');
    if (!article) return [basicEntry(page)];
    I.applySettings(article);
    I.assignHeadingIds(article);

    let current = basicEntry(page);
    const sections = [current];

    [...article.children].forEach(el => {
      if (/^H[23]$/.test(el.tagName)) {
        current = { url: I.url(page.slug) + '#' + el.id, path: pathOf(page), group: groupOf(page), title: page.title, heading: el.textContent.trim(), text: '' };
        sections.push(current);
      } else if (el.tagName !== 'H1' && el.tagName !== 'SCRIPT') {
        current.text += ' ' + textOf(el);
      }
    });
    return sections;
  }

  // Три очереди с общим списком. При смене раздела берём только нужные страницы.
  async function buildIndex() {
    indexing = true;
    const parser = new DOMParser();
    async function worker() {
      while (modal.classList.contains('is-open') && input.value.trim()) {
        const page = I.all.find(p => (!scope || groupOf(p) === scope) && !index.has(p.slug));
        if (!page) break;
        index.set(page.slug, [basicEntry(page)]);
        try {
          const response = await fetch(I.url(page.slug));
          if (response.ok) {
            const doc = parser.parseFromString(await response.text(), 'text/html');
            index.set(page.slug, sectionsOf(page, doc));
          }
        } catch { /* Если сеть недоступна, остаётся поиск по описанию. */ }
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    indexing = false;
    if (modal.classList.contains('is-open')) render(input.value);
  }

  // ---------- Поиск ----------
  const normalize = s => s.toLowerCase().replace(/ё/g, 'е');

  const splitWords = query => normalize(query).split(/[^a-zа-я0-9]+/).filter(Boolean);

  // Отрезаем окончание у длинных слов: «потеряшку» найдёт и «потеряшка», и «потеряшки»
  const stem = w => (w.length > 5 ? w.slice(0, w.length - 2) : w);
  const stems = query => splitWords(query).map(stem);

  const escapeRegExp = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Совпадения ищем в исходном тексте и только потом экранируем — иначе запрос «39» или «amp»
  // попадал бы внутрь &#39; / &amp; и ломал разметку. normalize не меняет длину, так что позиции совпадают
  function highlight(text, query) {
    const words = splitWords(query);
    if (!words.length) return I.escapeHtml(text);
    // У длинных слов окончание отрезано (см. stem) — подсвечиваем до конца слова, вместе с окончанием.
    // Короткие («о», «39») — ровно то, что ввели, иначе «о» в середине слова выделяла бы его хвост
    const patterns = words
      .sort((a, b) => stem(b).length - stem(a).length)
      .map(w => (stem(w) === w ? escapeRegExp(w) : escapeRegExp(stem(w)) + '[a-zа-я0-9]*'));
    const re = new RegExp(patterns.join('|'), 'g');
    const lower = normalize(text);
    let html = '';
    let last = 0;
    for (const m of lower.matchAll(re)) {
      const end = m.index + m[0].length;
      html += I.escapeHtml(text.slice(last, m.index)) + '<mark>' + I.escapeHtml(text.slice(m.index, end)) + '</mark>';
      last = end;
    }
    return html + I.escapeHtml(text.slice(last));
  }

  function snippet(text, words) {
    const lower = normalize(text);
    let pos = -1;
    for (const w of words) {
      const p = lower.indexOf(w);
      if (p !== -1 && (pos === -1 || p < pos)) pos = p;
    }
    if (pos === -1) return text.trim().slice(0, 140) + (text.length > 140 ? '…' : '');
    const start = Math.max(0, pos - 50);
    return (start > 0 ? '…' : '') + text.slice(start, start + 160).trim() + (start + 160 < text.length ? '…' : '');
  }

  function search(query) {
    const words = stems(query);
    if (!words.length) return [];
    const found = [];
    I.all.filter(p => !scope || groupOf(p) === scope)
      .flatMap(p => index.get(p.slug) || [basicEntry(p)]).forEach(entry => {
      const title = normalize(entry.title);
      const heading = normalize(entry.heading);
      const text = normalize(entry.text);
      let score = 0;
      for (const w of words) {
        const s = (title.includes(w) ? 10 : 0) + (heading.includes(w) ? 6 : 0) + (text.includes(w) ? 1 : 0);
        if (!s) return; // все слова запроса должны найтись
        score += s;
      }
      found.push({ entry, score, words });
    });
    return found.sort((a, b) => b.score - a.score).slice(0, MAX_RESULTS);
  }

  function render(query) {
    // The search field stays put when the list shrinks to a single result.
    if (!list.childElementCount) return renderResults(query);
    ImperialUI.motion.resize(list.parentElement, () => renderResults(query));
  }

  function renderResults(query) {
    const q = query.trim();

    if (!q) {
      // Пустой запрос — подсказки: страницы выбранного раздела или следующий урок и справочник
      const nextLesson = I.progress.next();
      const pages = scope
        ? I.all.filter(page => groupOf(page) === scope)
        : (nextLesson ? [nextLesson] : []).concat(I.reference, I.tools);
      results = pages.map(page => ({
        url: I.url(page.slug),
        path: pathOf(page),
        titleHtml: I.escapeHtml(page.title),
        headingHtml: '',
        snippetHtml: I.escapeHtml(page.description || ''),
      }));
    } else {
      if (canFetch && !indexing && I.all.some(p => (!scope || groupOf(p) === scope) && !index.has(p.slug))) {
        buildIndex();
      }
      results = search(q).map(({ entry, words }) => ({
        url: entry.url,
        path: entry.path,
        titleHtml: highlight(entry.title, q),
        headingHtml: entry.heading ? highlight(entry.heading, q) : '',
        snippetHtml: entry.text.trim() ? highlight(snippet(entry.text, words), q) : '',
      }));
    }

    if (!results.length) {
      if (indexing && q) {
        list.innerHTML = '<li class="search-empty" role="status">Ищу по тексту страниц…</li>';
        return;
      }
      list.innerHTML = scope
        ? `<li class="search-empty">В разделе «${I.escapeHtml(scopeTitle(scope))}» ничего не нашлось по запросу «${I.escapeHtml(q)}».
            <button class="btn btn--ghost search-all" data-slot="button" data-variant="outline" type="button" data-scope-all>Искать везде</button></li>`
        : `<li class="search-empty">Ничего не нашлось по запросу «${I.escapeHtml(q)}».</li>`;
      return;
    }

    list.innerHTML = results.map((r, i) => `
      <li class="search-result" role="option">
        <a href="${r.url}" data-i="${i}">
          <div class="search-result-path">${I.escapeHtml(r.path)}</div>
          <div class="search-result-title">${r.titleHtml}${r.headingHtml ? ` <span>${I.icon('chevron-right')} ${r.headingHtml}</span>` : ''}</div>
          ${r.snippetHtml ? `<div class="search-result-snippet">${r.snippetHtml}</div>` : ''}
        </a>
      </li>`).join('');
    if (indexing && q) list.insertAdjacentHTML('beforeend', '<li class="search-empty" role="status">Ищу по тексту страниц…</li>');
    if (I.decorateLocks) I.decorateLocks(list);
    select(0);
  }

  function select(i) {
    const links = list.querySelectorAll('a');
    if (!links.length) return;
    selected = (i + links.length) % links.length;
    links.forEach((a, n) => a.classList.toggle('is-selected', n === selected));
    links[selected].scrollIntoView({ block: 'nearest' });
  }

  list.addEventListener('mousemove', e => {
    const a = e.target.closest('a[data-i]');
    if (a && Number(a.dataset.i) !== selected) select(Number(a.dataset.i));
  });
  // Переход к разделу той же страницы — окно закрываем сами
  list.addEventListener('click', e => { if (e.target.closest('a')) close(); });
})();
