// Страница сертификата (pages/certificate.html). Настройки и тексты — certificate в scripts/site-data.js.
// Обучение ещё не пройдено — сколько осталось и кнопка «Начать» / «Продолжить». Пройдено:
//   1) поздравление: похвала по итоговому баллу, достижения, конфетти (один раз);
//   2) поле ФИО (сотрудник вписывает сам, хранится в вашем профиле) и сертификат с итогами для руководителя;
//   3) «Распечатать / PDF» — на листе только сертификат, А4 альбомом;
//   4) подробная статистика: баллы тестов, попытки, время за уроками, дни, путь по модулям.
// Должен загружаться до reveal.js и counter.js — они оживляют построенные здесь блоки.
(function () {
  const I = window.Imperial;
  const root = document.querySelector('[data-certificate]');
  if (!I || !root || !I.site.certificate) return;

  const C = I.site.certificate;
  const NAME_KEY = 'imperial-certificate'; // { name, celebrated }
  const esc = I.escapeHtml;

  // ---------- Мелочи ----------
  const plural = (n, one, few, many) => {
    const d = n % 10, h = n % 100;
    return d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
  };
  const count = (n, forms) => `${n} ${plural(n, ...forms)}`;
  const pct = (score, total) => (total ? Math.round(score / total * 100) : 0);
  const dayKey = ts => {
    const d = new Date(ts);
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  };
  const dayStart = ts => new Date(ts).setHours(0, 0, 0, 0);
  const fmtDate = ts => new Date(ts).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/\s*г\.?$/, '');
  const fmtDay = ts => new Date(ts).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  const fmtShort = ts => new Date(ts).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
  function fmtDuration(sec) {
    const min = Math.round(sec / 60);
    if (min < 1) return 'меньше минуты';
    const h = Math.floor(min / 60), m = min % 60;
    if (!h) return `${m} мин`;
    return m ? `${h} ч ${m} мин` : `${h} ч`;
  }

  function loadSaved() {
    try { return JSON.parse(accountStorage.getItem(NAME_KEY)) || {}; } catch (e) { return {}; }
  }
  function store(patch) {
    try { accountStorage.setItem(NAME_KEY, JSON.stringify(Object.assign(loadSaved(), patch))); } catch (e) { /* приватный режим */ }
  }

  // ---------- ФИО ----------
  // «иванов  иван» → «Иванов Иван»; двойные фамилии через дефис — тоже с заглавных
  const tidy = s => s.replace(/\s+/g, ' ').trim().split(' ')
    .map(w => w.split('-').map(p => (p ? p[0].toUpperCase() + p.slice(1).toLowerCase() : p)).join('-')).join(' ');
  function nameError(s) {
    const v = s.replace(/\s+/g, ' ').trim();
    if (!v) return 'Впишите фамилию и имя';
    if (!/^[A-Za-zА-Яа-яЁё'’ -]+$/.test(v)) return 'Только буквы, пробел и дефис';
    if (v.split(' ').length < 2) return 'Нужны хотя бы фамилия и имя';
    return '';
  }
  // Для похвалы — имя: второе слово в «Фамилия Имя Отчество»
  const firstName = name => { const w = name.split(' '); return w[1] || w[0] || ''; };

  // ---------- Данные для статистики ----------
  function collect() {
    const h = I.progress.history();
    const tests = I.lessons.filter(l => l.type === 'quiz').map(l => {
      const r = h.quiz[l.slug] || null;
      const best = r ? r.best || { score: r.score, total: r.total } : null;
      return {
        lesson: l, module: l.module, best,
        bestPct: best ? pct(best.score, best.total) : 0,
        firstPct: r && r.first ? pct(r.first.score, r.first.total) : null,
        attempts: r ? r.attempts || null : null,
        passedOn: r ? r.passedOn || null : null,
        pass: (r && r.pass) || I.site.passPercent,
        passedAt: (r && r.passedAt) || h.done[l.slug] || null,
      };
    });
    const doneTimes = Object.values(h.done).filter(Boolean);
    const firstTimes = Object.values(h.quiz).map(r => r && r.first && r.first.at).filter(Boolean);
    const started = Math.min(...[h.started, ...doneTimes, ...firstTimes].filter(Boolean));
    const finished = Math.max(...doneTimes);
    const days = new Set(doneTimes.map(dayKey));
    h.days.forEach(d => { const [y, m, dd] = d.split('-').map(Number); days.add(`${y}-${m - 1}-${dd}`); });
    const timeOf = list => list.reduce((sum, l) => sum + (h.time[l.slug] || 0), 0);

    const modules = I.site.modules.map((module, index) => {
      const list = I.lessons.filter(l => l.module === module);
      return {
        module, index,
        lessons: list.filter(l => l.type !== 'quiz').length,
        time: timeOf(list),
        finished: Math.max(0, ...list.map(l => h.done[l.slug] || 0)),
        test: tests.find(t => t.module === module) || null,
      };
    });

    const known = tests.every(t => t.passedOn);
    return {
      tests, modules,
      avg: tests.length ? Math.round(tests.reduce((s, t) => s + t.bestPct, 0) / tests.length) : 100,
      firstTry: known ? tests.filter(t => t.passedOn === 1).length : null,
      attempts: tests.every(t => t.attempts) ? tests.reduce((s, t) => s + t.attempts, 0) : null,
      started, finished,
      span: Math.round((dayStart(finished) - dayStart(started)) / 864e5) + 1,
      activeDays: days.size,
      time: timeOf(I.lessons),
      lessonCount: I.lessons.filter(l => l.type !== 'quiz').length,
    };
  }

  function achievements(s) {
    const list = [{ icon: 'graduation', title: 'Курс пройден', text: `${count(s.modules.length, ['модуль', 'модуля', 'модулей'])}, ${count(s.tests.length, ['тест', 'теста', 'тестов'])}` }];
    if (s.firstTry !== null && s.tests.length && s.firstTry === s.tests.length) list.push({ icon: 'zap', title: 'С первой попытки', text: 'Все тесты сданы сразу' });
    if (s.tests.length && s.tests.every(t => t.bestPct >= 90)) list.push({ icon: 'target', title: 'Отличник', text: 'Каждый тест — от 90%' });
    const perfect = s.tests.filter(t => t.bestPct === 100).length;
    if (perfect) list.push({ icon: 'check', title: 'Без единой ошибки', text: `${count(perfect, ['тест', 'теста', 'тестов'])} на 100%` });
    if (s.tests.some(t => t.passedOn > 1)) list.push({ icon: 'shield', title: 'Упорство', text: 'Не сдались и пересдали тест' });
    if (s.span <= 3) list.push({ icon: 'clock', title: 'Быстрый старт', text: s.span === 1 ? 'Всё обучение — за один день' : `Всё обучение — за ${s.span} дня` });
    return list;
  }

  function praise(s, name) {
    const item = (C.praise || []).slice().sort((a, b) => b.from - a.from).find(p => s.avg >= p.from)
      || { title: 'Поздравляем, {name}!', text: '' };
    const fill = str => str
      .replace(/,?\s*\{name\}/g, name ? `, ${firstName(name)}` : '')
      .replace(/\{score\}/g, s.avg);
    return { title: fill(item.title), text: fill(item.text) };
  }

  // Номер сертификата: из ФИО, даты окончания и баллов — один и тот же для одних и тех же итогов
  function certNumber(name, s) {
    const src = [name, s.finished, ...s.tests.map(t => (t.best ? `${t.best.score}/${t.best.total}` : '-'))].join('|');
    let h = 0x811c9dc5;
    for (const ch of src) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193) >>> 0;
    return `IMP-${new Date(s.finished).getFullYear()}-${h.toString(36).toUpperCase().padStart(6, '0').slice(-6)}`;
  }

  // ---------- Печать-эмблема ----------
  function seal(id) {
    return `
      <svg class="seal" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
        <defs><path id="seal-arc-${id}" d="M60 60 m-42 0 a42 42 0 1 1 84 0 a42 42 0 1 1 -84 0"/></defs>
        <circle class="seal-ring" cx="60" cy="60" r="57" pathLength="100"/>
        <circle class="seal-dots" cx="60" cy="60" r="52.5"/>
        <text class="seal-text"><textPath href="#seal-arc-${id}" textLength="258" lengthAdjust="spacing">${esc(C.academy)} · ОБУЧЕНИЕ ПРОЙДЕНО ·</textPath></text>
        <circle class="seal-core" cx="60" cy="60" r="31"/>
        <!-- Внешняя группа ставит значок в центр, внутреннюю анимирует CSS (иначе анимация сбивает положение) -->
        <g transform="translate(42 42) scale(1.5)"><g class="seal-icon">
          <path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/>
          <path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>
        </g></g>
      </svg>`;
  }

  // ---------- Сертификат ----------
  // Период: одна дата, если уложились в день; на узком экране переносится только по тире
  function period(s) {
    const from = fmtShort(s.started), to = fmtShort(s.finished);
    return from === to ? `<span>${to}</span>` : `<span>${from} —</span> <span>${to}</span>`;
  }

  function sheet(name, s) {
    const rows = s.modules.map(m => {
      const t = m.test;
      return `<tr>
        <td>${m.index + 1}. ${esc(m.module.title)}</td>
        <td>${t && t.best ? `<span>${t.best.score} из ${t.best.total}</span> <span>· ${t.bestPct}%</span>` : '—'}</td>
        <td>${t ? (t.attempts || '—') : '—'}</td>
        <td>${m.finished ? fmtShort(m.finished) : '—'}</td>
      </tr>`;
    }).join('');
    return `
      <article class="cert" aria-label="Сертификат">
        <div class="cert-frame">
          <span class="cert-corner cert-corner--tl"></span><span class="cert-corner cert-corner--tr"></span>
          <span class="cert-corner cert-corner--bl"></span><span class="cert-corner cert-corner--br"></span>
          <header class="cert-top">
            <div class="cert-logo">${esc(accountSite.brand)}</div>
            <div class="cert-no"><small>Сертификат №</small><b>${certNumber(name, s)}</b></div>
          </header>
          <div class="cert-main">
            <div class="cert-kicker">${esc(C.academy)}</div>
            <h2 class="cert-title">Сертификат</h2>
            <p class="cert-sub">о прохождении обучения</p>
            <div class="cert-name${name ? '' : ' is-empty'}${name.length > 34 ? ' is-long' : ''}">${esc(name || 'Фамилия Имя Отчество')}</div>
            <p class="cert-text">Программа «${esc(C.program)}» пройдена полностью:
              ${count(s.modules.length, ['модуль', 'модуля', 'модулей'])}, ${count(s.lessonCount, ['урок', 'урока', 'уроков'])},
              ${count(s.tests.length, ['тест', 'теста', 'тестов'])}. Итоговый балл — <b>${s.avg}%</b>.</p>
          </div>
          <dl class="cert-stats">
            <div><dt>Итоговый балл</dt><dd>${s.avg}%</dd></div>
            <div><dt>Тесты с первой попытки</dt><dd>${s.firstTry !== null ? `${s.firstTry} из ${s.tests.length}` : '—'}</dd></div>
            <div><dt>Период обучения</dt><dd>${period(s)}</dd></div>
            <div><dt>Время за уроками</dt><dd>${s.time >= 60 ? `≈ ${fmtDuration(s.time)}` : '—'}</dd></div>
          </dl>
          <table class="cert-table">
            <thead><tr><th>Модуль</th><th>Тест</th><th>Попыток</th><th>Завершён</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
          <footer class="cert-bottom">
            <div class="cert-sign"><b>${fmtDate(s.finished)}</b><span class="cert-line"></span><small>Дата окончания обучения</small></div>
            <div class="cert-seal">${seal('cert')}</div>
            <div class="cert-sign"><b>&nbsp;</b><span class="cert-line"></span><small>${esc(C.signer)} · подпись</small></div>
          </footer>
        </div>
      </article>`;
  }

  // ---------- Статистика ----------
  function statsHtml(s) {
    const tiles = [
      { label: 'Итоговый балл', value: s.avg, suffix: '%', note: 'средний по лучшим попыткам', hero: true },
      { label: 'С первой попытки', value: s.firstTry, suffix: ` из ${s.tests.length}`, note: s.attempts ? `всего попыток: ${s.attempts}` : 'попытки не сохранились' },
      { label: 'Дней обучения', value: s.span, suffix: '', note: `занимались ${count(s.activeDays, ['день', 'дня', 'дней'])}` },
      { label: 'Время за уроками', text: s.time >= 60 ? fmtDuration(s.time) : '—', note: s.time >= 60 ? 'пока урок был открыт и вы занимались' : 'время начали считать недавно' },
    ];
    const tileHtml = tiles.map(t => `
      <div class="cert-tile${t.hero ? ' is-hero' : ''}">
        <div class="cert-tile-label">${t.label}</div>
        <div class="cert-tile-value"${t.value != null ? ` data-count="${t.value}" data-suffix="${esc(t.suffix)}"` : ''}>${t.value != null ? `${t.value}${esc(t.suffix)}` : esc(t.text || '—')}</div>
        <div class="cert-tile-note">${t.note}</div>
      </div>`).join('');

    // Полосы: лучший результат каждого теста, черта — порог зачёта
    const bars = s.tests.map((t, i) => {
      const details = [
        t.firstPct !== null ? `первая попытка — ${t.firstPct}%` : null,
        t.attempts ? count(t.attempts, ['попытка', 'попытки', 'попыток']) : null,
        t.passedAt ? `сдан ${fmtDay(t.passedAt)}` : null,
      ].filter(Boolean).join(' · ');
      return `
        <li class="cert-bar" style="--v:${t.bestPct / 100};--pass:${t.pass}%;--k:${i}">
          <div class="cert-bar-label"><b>${esc(t.module.title)}</b>${details ? `<small>${details}</small>` : ''}</div>
          <div class="cert-bar-track" title="${esc(t.module.title)}: ${t.bestPct}%${details ? ' — ' + details : ''}">
            <span class="cert-bar-fill"></span>
            <span class="cert-bar-pass" aria-hidden="true"></span>
          </div>
          <div class="cert-bar-value">${t.bestPct}%</div>
        </li>`;
    }).join('');
    const passMark = s.tests.length ? s.tests[0].pass : 80;

    // Путь: начало → модули → финиш
    const steps = [{ title: 'Начало обучения', date: s.started, icon: 'book' }]
      .concat(s.modules.map(m => ({
        title: `Модуль ${m.index + 1} · ${m.module.title}`,
        date: m.finished,
        icon: 'check',
        note: [count(m.lessons, ['урок', 'урока', 'уроков']), m.time >= 60 ? fmtDuration(m.time) : null,
          m.test && m.test.best ? `тест ${m.test.bestPct}%` : null].filter(Boolean).join(' · '),
      })))
      .concat({ title: 'Обучение пройдено', date: s.finished, icon: 'graduation', last: true });
    const timeline = steps.map(st => `
      <li class="cert-step${st.last ? ' is-last' : ''}">
        <span class="cert-step-dot">${I.icon(st.icon)}</span>
        <div><b>${esc(st.title)}</b><small>${st.date ? fmtDate(st.date) : ''}${st.note ? ` · ${st.note}` : ''}</small></div>
      </li>`).join('');

    const table = s.modules.map(m => `<tr>
        <td><b>${m.index + 1}. ${esc(m.module.title)}</b></td>
        <td data-label="Уроков">${m.lessons}</td>
        <td data-label="Время">${m.time >= 60 ? fmtDuration(m.time) : '—'}</td>
        <td data-label="Тест">${m.test && m.test.best ? `${m.test.best.score} из ${m.test.best.total} (${m.test.bestPct}%)` : '—'}</td>
        <td data-label="Первая попытка">${m.test && m.test.firstPct !== null ? `${m.test.firstPct}%` : '—'}</td>
        <td data-label="Попыток">${m.test && m.test.attempts ? m.test.attempts : '—'}</td>
        <td data-label="Завершён">${m.finished ? fmtShort(m.finished) : '—'}</td>
      </tr>`).join('');

    return `
      <div class="cert-tiles" data-stagger>${tileHtml}</div>

      <div class="cert-panels">
        <div class="cert-panel" data-reveal>
          <h3>Результаты тестов</h3>
          <p class="cert-panel-note">Лучшая попытка по каждому модулю. Черта — порог зачёта ${passMark}%.</p>
          <ol class="cert-bars">${bars}</ol>
        </div>
        <div class="cert-panel" data-reveal>
          <h3>Ваш путь</h3>
          <ol class="cert-steps" data-stagger>${timeline}</ol>
        </div>
      </div>

      <h3 class="cert-table-title">По модулям</h3>
      <div class="table-wrap" data-reveal>
        <table class="table">
          <thead><tr><th>Модуль</th><th>Уроков</th><th>Время</th><th>Тест</th><th>Первая попытка</th><th>Попыток</th><th>Завершён</th></tr></thead>
          <tbody>${table}</tbody>
        </table>
      </div>`;
  }

  // ---------- Обучение пройдено ----------
  function renderDone() {
    const s = collect();
    const saved = loadSaved();
    let name = saved.name && !nameError(saved.name) ? saved.name : '';
    const p = praise(s, name);

    root.innerHTML = `
      <section class="cert-hero">
        <div class="cert-medal">${seal('hero')}</div>
        <div class="cert-hero-text">
          <div class="cert-eyebrow">${esc(C.academy)} · обучение пройдено</div>
          <h1 data-praise-title>${esc(p.title)}</h1>
          <p class="lead" data-praise-text>${esc(p.text)}</p>
          <ul class="cert-badges" data-stagger>${achievements(s).map(a => `
            <li class="cert-badge" data-slot="item" data-variant="outline"><span class="cert-badge-icon">${I.icon(a.icon)}</span><span><b>${esc(a.title)}</b><small>${esc(a.text)}</small></span></li>`).join('')}
          </ul>
        </div>
      </section>

      <section class="cert-section">
        <div class="cert-section-head" data-reveal>
          <h2>Ваш сертификат</h2>
          <p>Впишите ФИО — оно появится на сертификате. Сертификат можно распечатать или сохранить в PDF и показать руководителю.</p>
        </div>
        <form class="cert-form" novalidate data-reveal>
          <label class="cert-field" data-slot="field">
            <span>Фамилия Имя Отчество</span>
            <input data-slot="input" type="text" name="name" required title="" aria-describedby="cert-name-error" autocomplete="name" autocapitalize="words" spellcheck="false" maxlength="60"
              placeholder="Иванов Иван Иванович" enterkeyhint="done" value="${esc(name)}">
          </label>
          <button class="btn btn--gold" data-slot="button" data-variant="default" data-size="default" type="submit">${I.icon('printer')} Распечатать / PDF</button>
          <p id="cert-name-error" class="cert-error" aria-live="polite"></p>
        </form>
        <div class="cert-sheet" data-sheet data-reveal="scale">${sheet(name, s)}</div>
        <p class="cert-hint">${I.icon('lightbulb')} В окне печати выберите «Сохранить как PDF». Ориентация — альбомная, поля — нет.</p>
      </section>

      <section class="cert-section cert-section--stats">
        <div class="cert-section-head" data-reveal>
          <h2>Как вы проходили обучение</h2>
          <p>Подробная статистика по тестам, времени и модулям. Она хранится в вашем профиле.</p>
        </div>
        ${statsHtml(s)}
      </section>

      <div class="cert-actions" data-slot="button-group" data-orientation="horizontal" role="group" aria-label="Навигация по курсу">
        <a class="btn btn--ghost" data-slot="button" data-variant="outline" data-size="default" href="${I.home}">${I.icon('arrow-left')} На главную</a>
        <a class="btn btn--ghost" data-slot="button" data-variant="outline" data-size="default" href="${I.url(I.lessons[0].slug)}#menu">${I.icon('list-checks')} Меню курса</a>
      </div>`;

    const form = root.querySelector('.cert-form');
    const input = form.querySelector('input');
    const error = form.querySelector('.cert-error');
    const sheetEl = root.querySelector('[data-sheet]');
    const titleEl = root.querySelector('[data-praise-title]');
    const textEl = root.querySelector('[data-praise-text]');

    const printedName = sheetEl.querySelector('.cert-name');
    const printedNumber = sheetEl.querySelector('.cert-no b');

    // final — поле покинули или нажали «Распечатать»: тогда приводим ФИО в порядок, показываем ошибку и сохраняем
    function apply(value, final) {
      const err = nameError(value);
      name = err ? '' : tidy(value);
      if (final && !err) input.value = name;
      error.textContent = final ? err : '';
      input.setAttribute('aria-invalid', String(Boolean(final && err)));
      // При наборе обновляем только переменные строки — печать и рамка остаются на месте.
      printedName.textContent = name || 'Фамилия Имя Отчество';
      printedName.classList.toggle('is-empty', !name);
      printedName.classList.toggle('is-long', name.length > 34);
      printedNumber.textContent = certNumber(name, s);
      const pr = praise(s, name);
      titleEl.textContent = pr.title;
      textEl.textContent = pr.text;
      if (final && !err && name !== saved.name) {
        saved.name = name;
        store({ name });
        I.toast(Object.assign(I.message('certificateSaved'), { id: 'certificate-saved', duration: 3000 }));
      }
    }
    input.addEventListener('input', () => apply(input.value, false));
    input.addEventListener('change', () => apply(input.value, true));
    form.addEventListener('submit', e => {
      e.preventDefault();
      apply(input.value, true);
      if (!name) {
        I.toast(Object.assign(I.message('certificateNameMissing'), { id: 'certificate-name' }));
        input.focus();
        return;
      }
      input.blur();
      setTimeout(() => window.print(), 100);
    });

    // Поздравляем один раз на каждое прохождение
    if (saved.celebrated !== s.finished && I.confetti && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setTimeout(I.confetti, 700);
      store({ celebrated: s.finished });
    }
  }

  // ---------- Ещё не пройдено ----------
  function renderLocked() {
    const o = I.progress.overall();
    const next = I.progress.next();
    const left = o.total - o.done;
    const modules = I.site.modules.map((m, i) => {
      const st = I.progress.moduleStats(m);
      const state = st.done === st.total ? 'is-done' : I.progress.isModuleLocked(m) ? 'is-locked' : 'is-open';
      const icon = state === 'is-done' ? 'check' : state === 'is-locked' ? 'lock' : 'arrow-right';
      return `<li class="cert-step ${state}"><span class="cert-step-dot">${I.icon(icon)}</span><div><b>${i + 1}. ${esc(m.title)}</b><small>${st.done} из ${st.total}</small></div></li>`;
    }).join('');

    root.innerHTML = `
      <section class="cert-locked">
        <div class="cert-medal is-locked">${seal('locked')}<span class="cert-lock">${I.icon('lock')}</span></div>
        <h1>Сертификат ждёт вас</h1>
        <p class="lead">Он откроется, когда вы пройдёте все уроки и сдадите тесты всех модулей.
          Осталось: ${count(left, ['урок или тест', 'урока или теста', 'уроков и тестов'])}.</p>
        <div class="cert-progress"><div class="progress"><div class="progress-fill" style="width:${o.percent}%"></div></div><b>${o.percent}%</b></div>
        ${next ? `<a class="btn btn--gold cert-continue" data-slot="button" data-variant="default" data-size="default" href="${I.url(next.slug)}">${o.done ? 'Продолжить' : 'Начать'}: ${esc(next.title)} ${I.icon('arrow-right')}</a>` : ''}
        <ol class="cert-steps cert-steps--modules">${modules}</ol>
      </section>`;
  }

  let complete = null;
  function render(force) {
    const done = I.lessons.length > 0 && I.progress.overall().percent === 100;
    if (done === complete && !force) return; // ФИО и статистику не перерисовываем зря
    complete = done;
    root.classList.toggle('is-complete', done);
    (done ? renderDone : renderLocked)();
  }
  render();
  // Прогресс изменился в другой вкладке: сдан последний тест или прогресс сброшен
  document.addEventListener('imperial:progress', () => render(!complete));
})();
