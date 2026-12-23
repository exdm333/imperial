// Словарь терминов: алфавитный указатель, группы по буквам и фильтр по слову.
// Термины в HTML пишутся парами <dt>…</dt><dd>…</dd> в любом порядке — скрипт сам отсортирует
// их и разложит по буквам. Латиница собирается в группу «A–Z», цифры и знаки — в «#».
// Нажатие на букву показывает только её термины, повторное — снова все. Ctrl+F — в поле фильтра.
(function () {
  const I = window.Imperial;
  const source = document.querySelector('.doc-content dl.glossary');
  if (!I || !source) return;

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const LATIN = 'A–Z';
  const OTHER = '#';
  const ALPHABET = 'АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЭЮЯ'.split('');
  const normalize = s => s.toLowerCase().replace(/ё/g, 'е');
  const collator = new Intl.Collator('ru', { sensitivity: 'base', numeric: true });
  const plural = (n, one, few, many) => {
    const d = n % 10, h = n % 100;
    return d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
  };

  function letterOf(title) {
    const c = title.charAt(0).toUpperCase();
    if (c === 'Ё') return 'Е';
    if (/[А-Я]/.test(c)) return c;
    if (/[A-Z]/.test(c)) return LATIN;
    return OTHER;
  }

  // ---------- Термины ----------
  // У термина может быть несколько <dd> — переносим их вместе
  const terms = [...source.querySelectorAll(':scope > dt')].map(dt => {
    const dds = [];
    for (let el = dt.nextElementSibling; el && el.tagName === 'DD'; el = el.nextElementSibling) dds.push(el);
    const title = dt.textContent.trim();
    return {
      dt, dds, title,
      letter: letterOf(title),
      search: normalize(title + ' ' + dds.map(dd => dd.textContent).join(' ')),
      html: dt.innerHTML,
      plain: !dt.children.length, // подсвечиваем совпадение только в термине без вложенной разметки
    };
  });
  // Кириллица по алфавиту, затем латиница, затем остальное
  const rank = letter => (letter === OTHER ? 2 : letter === LATIN ? 1 : 0);
  terms.sort((a, b) => rank(a.letter) - rank(b.letter) || collator.compare(a.title, b.title));

  const letters = [...new Set(terms.map(t => t.letter))];
  const groupsEl = document.createElement('div');
  groupsEl.className = 'glossary-groups';
  const groups = letters.map((letter, g) => {
    const section = document.createElement('section');
    section.className = 'glossary-group';
    section.style.setProperty('--g', Math.min(g, 10));
    section.setAttribute('aria-label', `Буква ${letter}`);
    section.innerHTML = `<div class="glossary-letter${letter.length > 1 ? ' is-wide' : ''}">${letter}</div>`;
    const dl = document.createElement('dl');
    dl.className = 'glossary';
    terms.filter(t => t.letter === letter).forEach(t => {
      t.item = document.createElement('div');
      t.item.className = 'glossary-item';
      t.item.append(t.dt, ...t.dds);
      dl.append(t.item);
    });
    section.append(dl);
    groupsEl.append(section);
    return { letter, section, terms: terms.filter(t => t.letter === letter) };
  });

  // ---------- Панель: фильтр и алфавит ----------
  const abc = ALPHABET.concat(letters.includes(LATIN) ? LATIN : [], letters.includes(OTHER) ? OTHER : []);
  // На телефоне рядом с полем стоит счётчик терминов — длинная подсказка не помещается
  const hint = matchMedia('(max-width: 640px)').matches ? 'Найти термин' : 'Найти термин или слово в описании';
  const tools = document.createElement('div');
  tools.className = 'find glossary-tools is-pinned';
  tools.setAttribute('role', 'search');
  tools.innerHTML = `
    <div class="find-row">
      <label class="find-field">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
        <input class="find-input" type="search" placeholder="${hint}" aria-label="Найти термин" autocomplete="off" spellcheck="false" enterkeyhint="search">
        <span class="find-count" aria-live="polite"></span>
        <kbd class="find-kbd">Ctrl F</kbd>
      </label>
      <div class="find-nav">
        <button class="find-btn" data-slot="button" data-variant="ghost" data-size="icon-sm" type="button" data-clear aria-label="Сбросить фильтр">${I.icon('x')}</button>
      </div>
    </div>
    <nav class="glossary-abc" data-slot="toggle-group" role="group" aria-label="Алфавитный указатель">
      <button type="button" class="glossary-abc-all" data-slot="toggle" data-variant="outline" data-size="sm" data-letter="" aria-pressed="true">Все</button>
      ${abc.map(l => `<button type="button" data-slot="toggle" data-variant="outline" data-size="sm" data-letter="${l}" aria-pressed="false"${letters.includes(l) ? '' : ' disabled'}${l === LATIN ? ' class="glossary-abc-wide"' : ''}>${l}</button>`).join('')}
    </nav>`;

  const empty = document.createElement('div');
  empty.className = 'glossary-empty';
  empty.hidden = true;
  empty.innerHTML = `${I.icon('search')}<p>В словаре такого пока нет.</p>
    <button class="btn btn--ghost" data-slot="button" data-variant="outline" data-size="default" type="button" data-search-all>Поискать во всех уроках</button>`;

  source.before(tools);
  source.replaceWith(groupsEl);
  groupsEl.after(empty);

  const input = tools.querySelector('.find-input');
  const count = tools.querySelector('.find-count');
  const buttons = [...tools.querySelectorAll('[data-letter]')];
  let letter = '';

  // ---------- Фильтр ----------
  function highlight(title, q) {
    const at = normalize(title).indexOf(q);
    if (at === -1) return I.escapeHtml(title);
    return I.escapeHtml(title.slice(0, at)) + `<mark class="find-hit">${I.escapeHtml(title.slice(at, at + q.length))}</mark>` + I.escapeHtml(title.slice(at + q.length));
  }

  function apply() {
    const q = normalize(input.value.trim());
    let shown = 0;
    terms.forEach(t => {
      const ok = (!letter || t.letter === letter) && (!q || t.search.includes(q));
      t.item.hidden = !ok;
      if (ok) t.item.style.setProperty('--k', Math.min(shown++, 12));
      if (t.plain) t.dt.innerHTML = q && ok ? highlight(t.title, q) : t.html;
    });
    groups.forEach(g => { g.section.hidden = g.terms.every(t => t.item.hidden); });

    buttons.forEach(b => b.setAttribute('aria-pressed', b.dataset.letter === letter));
    tools.classList.toggle('is-active', Boolean(q || letter));
    tools.classList.toggle('is-empty', !shown);
    count.textContent = q || letter
      ? (shown ? `${shown} из ${terms.length}` : 'нет совпадений')
      : `${terms.length} ${plural(terms.length, 'термин', 'термина', 'терминов')}`;
    empty.hidden = Boolean(shown);

    // Оставшиеся термины заново «всплывают» по очереди
    if (!reduceMotion.matches) {
      groupsEl.classList.remove('is-filtered');
      void groupsEl.offsetWidth;
      groupsEl.classList.add('is-filtered');
    }
  }

  // Начало списка — сразу под прилипшей панелью
  function toListTop() {
    const offset = tools.getBoundingClientRect().bottom + 12;
    const top = groupsEl.getBoundingClientRect().top;
    if (top < offset) window.scrollBy({ top: top - offset, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
  }

  tools.addEventListener('click', e => {
    const btn = e.target.closest('[data-letter]');
    if (btn) {
      letter = btn.dataset.letter === letter ? '' : btn.dataset.letter;
      input.value = '';
      apply();
      toListTop();
      return;
    }
    if (e.target.closest('[data-clear]')) {
      letter = '';
      input.value = '';
      apply();
      input.focus();
    }
  });

  let timer = null;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      letter = '';
      apply();
      toListTop();
    }, 120);
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape' && (input.value || letter)) {
      e.preventDefault();
      letter = '';
      input.value = '';
      apply();
    }
  });

  empty.addEventListener('click', e => {
    if (e.target.closest('[data-search-all]') && I.openSearch) I.openSearch('', input.value.trim());
  });

  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.code !== 'KeyF' || e.shiftKey || e.altKey || document.activeElement === input) return;
    if (document.querySelector('.search-modal.is-open')) return;
    e.preventDefault();
    input.focus({ preventScroll: true });
    input.select();
  });

  apply();
  groupsEl.classList.remove('is-filtered'); // при загрузке — своя анимация групп, см. components.css
})();
