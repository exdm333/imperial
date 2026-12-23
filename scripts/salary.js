// Калькулятор зарплаты: <div data-salary></div> (pages/salary_calculator.html)
// Оплата смены = ставка пункта ÷ длина смены × отработанные часы × процент выполнения обязанностей.
// Процент выполнения = 100% минус проценты невыполненных обязанностей.
// Неделя, месяц и год — оплата смены × среднее число смен по графику.
// Ставка, обязанности, графики и НДФЛ — scripts/site-data.js → salary. Введённое сохраняется в профиле.
(function () {
  const I = window.Imperial;
  const root = document.querySelector('[data-salary]');
  if (!I || !root) return;

  const KEY = 'imperial-salary';
  const CFG = Object.assign(
    { rate: 2500, points: [], shiftHours: 12, shiftStart: I.site.shift.opening, tax: 13, duties: [], schedules: [] },
    I.site.salary
  );
  const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const PERIODS = [
    { id: 'shift', title: 'Смена', per: 'за смену' },
    { id: 'week', title: 'Неделя', per: 'за неделю' },
    { id: 'month', title: 'Месяц', per: 'за месяц' },
    { id: 'year', title: 'Год', per: 'за год' },
  ];
  // Свои графики — в дополнение к готовым из site-data.js
  const OWN_SCHEDULES = [
    { id: 'cycle', title: 'Свой цикл' },
    { id: 'days', title: 'Дни недели' },
    { id: 'month', title: 'Смен в месяц' },
  ];
  // Числовые поля: границы и шаг кнопок «−» / «+»
  const FIELDS = {
    rate: { min: 0, max: 100000, step: 100, int: true },
    hours: { min: 0.5, max: 24, step: 0.5 },
    work: { min: 1, max: 30, step: 1, int: true },
    rest: { min: 0, max: 30, step: 1, int: true },
    monthShifts: { min: 1, max: 31, step: 1, int: true },
    goal: { min: 0, max: 9999999, step: 1000, int: true },
  };
  const NBSP = '\u00a0'; // неразрывный пробел: число не отрывается от «₽» и «ч»
  const esc = I.escapeHtml;

  // ---------- Числа и текст ----------
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const toNumber = value => parseFloat(String(value).replace(/\s/g, '').replace(',', '.')) || 0;
  const num = (n, digits = 1) => n.toLocaleString('ru-RU', { maximumFractionDigits: digits });
  const money = n => num(Math.round(n), 0) + NBSP + '₽';
  const hoursText = h => num(h, 2) + NBSP + 'ч';

  function plural(n, forms) {
    if (!Number.isInteger(n)) return forms[1];
    const a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    return b === 1 ? forms[0] : b >= 2 && b <= 4 ? forms[1] : forms[2];
  }
  // «≈ 15,2 смены»: знак «≈» — только когда число пришлось округлить
  function shiftsText(n) {
    const digits = n >= 100 ? 0 : 1;
    const rounded = Math.round(n * 10 ** digits) / 10 ** digits;
    return `${Math.abs(rounded - n) > 1e-9 ? '≈' + NBSP : ''}${num(rounded)}${NBSP}${plural(rounded, ['смена', 'смены', 'смен'])}`;
  }

  const toMinutes = time => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };
  function toTime(minutes) {
    const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  }

  // ---------- Состояние ----------
  const DEFAULTS = {
    rate: CFG.rate, from: CFG.shiftStart, hours: CFG.shiftHours, official: true,
    missed: [],                // id невыполненных обязанностей
    schedule: (CFG.schedules[0] || OWN_SCHEDULES[0]).id,
    work: 2, rest: 2,          // «Свой цикл»: рабочих и выходных дней подряд
    days: [0, 1, 2, 3, 4],     // «Дни недели»: 0 — понедельник
    monthShifts: 15,           // «Смен в месяц»
    period: 'month', goal: 0,
  };
  const fresh = () => JSON.parse(JSON.stringify(DEFAULTS));

  function setField(name, value) {
    const f = FIELDS[name];
    const n = clamp(toNumber(value), f.min, f.max);
    state[name] = f.int ? Math.round(n) : Math.round(n * 100) / 100;
  }

  function load() {
    let saved = null;
    try { saved = JSON.parse(accountStorage.getItem(KEY)); } catch (e) { /* начнём с настроек по умолчанию */ }
    return Object.assign(fresh(), saved && typeof saved === 'object' ? saved : null);
  }
  // Сохранённое могло устареть (обязанность или график убрали из site-data.js) или испортиться
  function repair() {
    const raw = Object.assign({}, state);
    Object.keys(FIELDS).forEach(name => setField(name, raw[name]));
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(state.from)) state.from = DEFAULTS.from;
    state.official = state.official !== false;
    state.missed = (Array.isArray(state.missed) ? state.missed : []).filter(id => CFG.duties.some(d => d.id === id));
    state.days = [...new Set(Array.isArray(state.days) ? state.days : [])].filter(d => Number.isInteger(d) && d >= 0 && d <= 6);
    if (!state.days.length) state.days = DEFAULTS.days.slice();
    if (!CFG.schedules.concat(OWN_SCHEDULES).some(s => s.id === state.schedule)) state.schedule = DEFAULTS.schedule;
    if (!PERIODS.some(p => p.id === state.period)) state.period = DEFAULTS.period;
  }
  function save() {
    try { accountStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* без сохранения */ }
  }

  let state = load();
  repair();

  // ---------- Расчёт ----------
  const preset = () => CFG.schedules.find(s => s.id === state.schedule);
  function scheduleTitle() {
    const p = preset();
    if (p) return p.title;
    if (state.schedule === 'days') return state.days.slice().sort().map(d => DAYS[d]).join(', ');
    if (state.schedule === 'month') return `${shiftsText(state.monthShifts)} в месяц`;
    return `${state.work}/${state.rest}`;
  }
  function shiftsPerYear() {
    if (state.schedule === 'days') return state.days.length * 365 / 7;
    if (state.schedule === 'month') return state.monthShifts * 12;
    const cycle = preset() || state;
    return 365 * cycle.work / (cycle.work + cycle.rest);
  }

  function calc() {
    const hourly = state.rate / CFG.shiftHours;
    const full = hourly * state.hours; // оплата смены, если выполнено всё
    const missed = CFG.duties.filter(d => state.missed.includes(d.id));
    const percent = Math.max(0, 100 - missed.reduce((sum, d) => sum + d.percent, 0));
    const tax = state.official ? CFG.tax : 0;
    const year = shiftsPerYear();
    const shifts = { shift: 1, week: year * 7 / 365, month: year / 12, year };

    const periods = {};
    PERIODS.forEach(({ id }) => {
      const n = shifts[id];
      const base = Math.round(full * n);
      const gross = Math.round(full * n * percent / 100);
      const ndfl = Math.round(gross * tax / 100);
      periods[id] = { shifts: n, hours: state.hours * n, base, lost: base - gross, gross, tax: ndfl, net: gross - ndfl };
    });
    return { hourly, full, missed, percent, periods };
  }

  // ---------- Разметка (строится один раз, дальше меняются только значения) ----------
  function build() {
    let n = 0;
    const title = (text, live) => `
        <div class="salary-title"><span class="salary-num" aria-hidden="true">${++n}</span><b>${text}</b><span class="salary-live" data-out="${live}"></span></div>`;
    const pills = (name, items, label) => `
        <div class="salary-pills" data-slot="toggle-group" role="radiogroup" aria-label="${label}">
          ${items.map(it => `<label><input type="radio" name="salary-${name}" value="${esc(it.id)}"><span data-slot="toggle" data-variant="outline" data-size="default">${esc(it.title)}</span></label>`).join('')}
        </div>`;
    const addon = text => `<span data-slot="input-group-addon" aria-hidden="true">${text}</span>`;
    const stepper = (field, label, unit) => `
          <div class="salary-stepper" data-slot="input-group" role="group" aria-label="${label}">
            <button type="button" data-slot="button" data-variant="ghost" data-size="icon-sm" data-step="-1" data-for="${field}" aria-label="Меньше: ${label}">−</button>
            <input data-slot="input-group-control" type="text" inputmode="${FIELDS[field].int ? 'numeric' : 'decimal'}" data-field="${field}" aria-label="${label}" autocomplete="off">${unit ? addon(unit) : ''}
            <button type="button" data-slot="button" data-variant="ghost" data-size="icon-sm" data-step="1" data-for="${field}" aria-label="Больше: ${label}">+</button>
          </div>`;
    const moneyInput = (field, placeholder) => `
          <div class="salary-input" data-slot="input-group">
            <input data-slot="input-group-control" id="salary-${field}" type="text" inputmode="numeric" data-field="${field}" autocomplete="off" placeholder="${placeholder}">
            ${addon('₽')}
          </div>`;
    const timeInput = (field, prefix, label) => `
          <label data-slot="input-group">
            ${addon(prefix)}
            <input data-slot="input-group-control" type="time" data-time="${field}" aria-label="${label}">
          </label>`;

    const full = CFG.shiftHours;
    const chips = [[full, 'Полная смена'], [full * 2 / 3], [full / 2, 'Полсмены'], [full / 3]]
      .filter(([h]) => Number.isInteger(h * 2))
      .map(([h, text]) => `<button type="button" data-slot="toggle" data-variant="outline" data-size="sm" data-hours="${h}">${text ? text + ' · ' : ''}${hoursText(h)}</button>`).join('');
    const points = (CFG.points || [])
      .map(p => `<button type="button" data-slot="toggle" data-variant="outline" data-size="sm" data-rate="${+p.rate}">${esc(p.title)} · ${money(p.rate)}</button>`).join('');

    const shift = `
      <div class="salary-section" role="group" aria-label="Смена">${title('Смена', 'hourly')}
        <div class="salary-field">
          <label class="salary-label" for="salary-rate">Ставка пункта <small>за полную смену, ${hoursText(full)}</small></label>
          ${moneyInput('rate', '0')}
          ${points ? `<div class="salary-chips" data-slot="toggle-group" role="group" aria-label="Ставка">${points}</div>` : ''}
        </div>
        <div class="salary-field">
          <span class="salary-label">Отработано <small>по факту</small></span>
          <div class="salary-row">${stepper('hours', 'Отработано часов', 'ч')}
            <div class="salary-time">
              ${timeInput('from', 'с', 'Начало смены')}
              ${timeInput('to', 'до', 'Конец смены')}
            </div>
          </div>
          <div class="salary-chips" data-slot="toggle-group" role="group" aria-label="Длительность смены">${chips}</div>
        </div>
        <div class="salary-field">
          <span class="salary-label">Расчёт</span>${pills('job', [{ id: 'official', title: 'С налогом' }, { id: 'unofficial', title: 'Без налога' }], 'Расчёт налога')}
          <small class="salary-hint" data-out="job-hint"></small>
        </div>
      </div>`;

    const duties = !CFG.duties.length ? '' : `
      <div class="salary-section" role="group" aria-label="Обязанности за смену">${title('Обязанности за смену', 'percent')}
        <p class="salary-hint">Галочка — пункт выполнен. Снимите её, и процент пункта вычтется из оплаты смены.</p>
        <div class="progress salary-meter" aria-hidden="true"><div class="progress-fill" data-out="meter"></div></div>
        <ul class="salary-duties">${CFG.duties.map(d => `
          <li><label class="salary-duty">
            <input type="checkbox" data-slot="checkbox" data-duty="${esc(d.id)}">
            <span class="salary-duty-text"><b>${esc(d.title)}</b>${d.hint ? `<small>${esc(d.hint)}</small>` : ''}</span>
            <span class="salary-duty-cost" data-cost="${esc(d.id)}"></span>
          </label></li>`).join('')}
        </ul>
        <button class="salary-all" data-slot="button" data-variant="ghost" data-size="sm" type="button" data-all>${I.icon('check')}Отметить все</button>
      </div>`;

    const schedule = `
      <div class="salary-section" role="group" aria-label="График">${title('График', 'per-month')}${pills('schedule', CFG.schedules.concat(OWN_SCHEDULES), 'График работы')}
        <div class="salary-schedule">
          <div class="salary-sub" data-sub="cycle">
            <div class="salary-field"><span class="salary-label">Рабочих дней подряд</span>${stepper('work', 'Рабочих дней подряд')}</div>
            <div class="salary-field"><span class="salary-label">Выходных подряд</span>${stepper('rest', 'Выходных дней подряд')}</div>
          </div>
          <div class="salary-sub salary-days" data-slot="toggle-group" data-sub="days" role="group" aria-label="Рабочие дни недели">
            ${DAYS.map((d, i) => `<label><input type="checkbox" data-day="${i}"><span data-slot="toggle" data-variant="outline" data-size="default">${d}</span></label>`).join('')}
          </div>
          <div class="salary-sub" data-sub="month">
            <div class="salary-field"><span class="salary-label">Смен в месяц</span>${stepper('monthShifts', 'Смен в месяц')}</div>
          </div>
          <small class="salary-hint" data-out="schedule-hint"></small>
        </div>
      </div>`;

    const result = `
      <div class="salary-result">
        <div class="salary-tiles" role="group" aria-label="Период расчёта">${PERIODS.map(p => `
          <button class="salary-tile" data-slot="item" data-variant="outline" type="button" data-period="${p.id}">
            <small>${p.title}</small><b data-out="net-${p.id}"></b><span data-out="sub-${p.id}"></span>
          </button>`).join('')}
        </div>
        <div class="salary-receipt" data-out="receipt"></div>
        <div class="salary-insight" data-out="insight"></div>
        <div class="salary-goal">
          <label class="salary-label" for="salary-goal">Цель на месяц <small>сколько хотите получать на руки</small></label>
          <div class="salary-row">${moneyInput('goal', 'Например, 40 000')}
            <p data-out="goal"></p>
          </div>
        </div>
        <div class="salary-actions">
          <button class="btn btn--ghost" type="button" data-slot="button" data-variant="outline" data-size="default" data-reset>Сбросить</button>
          <button class="btn btn--gold" type="button" data-slot="button" data-variant="default" data-size="default" data-copy>${I.icon('copy')}Скопировать расчёт</button>
        </div>
      </div>`;

    root.innerHTML = `
      <div class="salary-head">
        <span class="salary-head-icon" aria-hidden="true">${I.icon('wallet')}</span>
        <div class="salary-head-item"><small>За смену, на руки</small><b data-out="head-shift"></b></div>
        <div class="salary-head-item"><small>За месяц, на руки</small><b data-out="head-month"></b></div>
      </div>${shift}${duties}${schedule}${result}`;
  }

  // ---------- Состояние → форма ----------
  const find = selector => root.querySelector(selector);
  const each = (selector, fn) => root.querySelectorAll(selector).forEach(fn);
  function out(name, html) {
    const el = find(`[data-out="${name}"]`);
    if (el && el.innerHTML !== html) el.innerHTML = html;
    return el;
  }

  // skip — поле, в которое сейчас печатают: его не переписываем, чтобы не сбивать ввод
  function sync(skip) {
    each('input[data-field]', input => {
      if (input === skip) return;
      const name = input.dataset.field;
      input.value = name === 'goal' && !state.goal ? '' : num(state[name], name === 'hours' ? 2 : 0);
    });
    const time = { from: state.from, to: toTime(toMinutes(state.from) + state.hours * 60) };
    each('[data-time]', input => { if (input !== skip) input.value = time[input.dataset.time]; });
    each('[name="salary-job"]', radio => { radio.checked = (radio.value === 'official') === state.official; });
    each('[name="salary-schedule"]', radio => { radio.checked = radio.value === state.schedule; });
    each('[data-duty]', box => { box.checked = !state.missed.includes(box.dataset.duty); });
    each('[data-day]', box => { box.checked = state.days.includes(+box.dataset.day); });
  }

  // ---------- Итог ----------
  function receiptHtml(r) {
    const p = r.periods[state.period];
    const many = state.period !== 'shift';
    const row = (title, note, value, mod) => `
        <div class="salary-line${mod ? ' ' + mod : ''}"><dt>${title}${note ? `<small>${note}</small>` : ''}</dt><dd>${value}</dd></div>`;

    const formula = `${money(state.rate)} ÷ ${hoursText(CFG.shiftHours)} × ${hoursText(state.hours)}`;
    const rows = [row('Оплата без вычетов', many ? `${formula} = ${money(r.full)} за смену, ${shiftsText(p.shifts)}` : formula, money(p.base))];
    if (CFG.duties.length) {
      rows.push(r.percent === 100
        ? row('Обязанности выполнены на 100%', '', `${I.icon('check')}без вычетов`, 'is-ok')
        : row(`Обязанности выполнены на ${num(r.percent)}%`, 'Не выполнено: ' + r.missed.map(d => esc(d.title)).join(', '), '−' + money(p.lost), 'is-minus'));
    }
    if (state.official) {
      rows.push(row('Начислено', '', money(p.gross)));
      rows.push(row(`НДФЛ ${num(CFG.tax)}%`, '', '−' + money(p.tax), 'is-minus'));
    }
    rows.push(row('На руки', '', money(p.net), 'is-total'));

    return `
      <div class="salary-receipt-head"><b>${PERIODS.find(x => x.id === state.period).title}</b><span>${many ? shiftsText(p.shifts) + ' · ' : ''}${num(Math.round(p.hours * 10) / 10)} ч</span></div>
      <dl>${rows.join('')}</dl>`;
  }

  function insightHtml(r) {
    const P = r.periods;
    const notes = [];
    if (CFG.duties.length) {
      notes.push(r.percent === 100
        ? `<p class="is-ok">${I.icon('check')}<span>В расчёте учтены все обязанности.</span></p>`
        : `<p class="is-warn">${I.icon('alert')}<span>В этой модели невыполненные обязанности вычитают <b>${money(P.shift.lost)}</b> со смены. Если так работать каждую смену — это <b>${money(P.month.lost)}</b> в месяц и <b>${money(P.year.lost)}</b> в год.</span></p>`);
    }
    if (state.official) {
      notes.push(`<p>${I.icon('alert')}<span>Расчёт за год приблизительный. Прогрессивная шкала НДФЛ, другие доходы и вычеты здесь не учитываются.</span></p>`);
    }
    return notes.join('');
  }

  function goalHtml(r) {
    if (!state.goal) return 'Впишите сумму — калькулятор покажет, сколько смен для неё нужно.';
    const perShift = r.periods.shift.net, month = r.periods.month;
    if (perShift <= 0) return 'Смена сейчас не оплачивается — проверьте ставку, часы и обязанности.';
    const need = Math.ceil(state.goal / perShift);
    const head = `Нужно смен в месяц: <b>${num(need, 0)}</b> — по ${money(perShift)} на руки за каждую.`;
    if (need > 31) return `${head} Это больше, чем дней в месяце: при такой оплате смены цель недостижима.`;
    return month.net >= state.goal
      ? `${head} График это закрывает: по нему выходит ${money(month.net)}.`
      : `${head} По графику — ${shiftsText(month.shifts)}, до цели не хватает ${money(state.goal - month.net)}.`;
  }

  let shownPeriod, shownSchedule;
  function update() {
    const r = calc();
    const P = r.periods;
    out('head-shift', money(P.shift.net));
    out('head-month', money(P.month.net));
    out('hourly', `${num(r.hourly, 2)} ₽ в час`);
    out('job-hint', state.official
      ? `Для примера вычитаем ${num(CFG.tax)}% из начисленной суммы.`
      : 'Расчёт без вычета налога. Итоговая выплата может отличаться.');
    each('[data-hours]', btn => btn.setAttribute('aria-pressed', +btn.dataset.hours === state.hours));
    each('[data-rate]', btn => btn.setAttribute('aria-pressed', +btn.dataset.rate === state.rate));

    if (CFG.duties.length) {
      const full = r.percent === 100;
      out('percent', `${full ? I.icon('check') : ''}Выполнено ${num(r.percent)}%`).classList.toggle('is-full', full);
      find('[data-out="meter"]').style.width = r.percent + '%';
      CFG.duties.forEach(d => {
        const missed = state.missed.includes(d.id), sign = missed ? '−' : '';
        const cost = find(`[data-cost="${CSS.escape(d.id)}"]`);
        cost.innerHTML = `<b>${sign}${num(d.percent)}%</b><small>${sign}${money(r.full * d.percent / 100)}</small>`;
        cost.parentNode.classList.toggle('is-missed', missed);
      });
      find('[data-all]').hidden = !state.missed.length;
    }

    out('per-month', `${shiftsText(P.month.shifts)} в месяц`);
    const schedule = () => {
      each('[data-sub]', el => { el.hidden = el.dataset.sub !== state.schedule; });
      out('schedule-hint', `В среднем ${shiftsText(P.week.shifts)} в неделю и ${shiftsText(P.year.shifts)} в год.`);
    };
    if (shownSchedule && shownSchedule !== state.schedule) ImperialUI.motion.swap(find('.salary-schedule'), schedule);
    else schedule();
    shownSchedule = state.schedule;

    PERIODS.forEach(({ id }) => {
      out('net-' + id, money(P[id].net));
      out('sub-' + id, id === 'shift' ? `${hoursText(state.hours)} · ${num(r.percent)}%` : shiftsText(P[id].shifts));
      find(`[data-period="${id}"]`).setAttribute('aria-pressed', String(id === state.period));
    });
    // При вводе ставки обновляем числа сразу. Плавно меняем сам расчёт лишь при смене периода.
    const receipt = () => out('receipt', receiptHtml(r));
    if (shownPeriod && shownPeriod !== state.period) ImperialUI.motion.swap(find('[data-out="receipt"]'), receipt);
    else receipt();
    shownPeriod = state.period;
    out('insight', insightHtml(r));
    out('goal', goalHtml(r));
    save();
  }

  // ---------- Копирование расчёта текстом ----------
  function summaryText() {
    const r = calc();
    const lines = [
      'Расчёт зарплаты — ' + accountSite.brand,
      `Ставка пункта: ${money(state.rate)} за ${hoursText(CFG.shiftHours)}`,
      `Отработано: ${hoursText(state.hours)} (${state.from}–${toTime(toMinutes(state.from) + state.hours * 60)})`,
    ];
    if (CFG.duties.length) {
      const missed = r.missed.map(d => `${d.title} −${num(d.percent)}%`).join('; ');
      lines.push(`Обязанности: выполнено ${num(r.percent)}%${missed ? ` (не выполнено: ${missed})` : ''}`);
    }
    lines.push(`Пример расчёта ${state.official ? `с вычетом ${num(CFG.tax)}%` : 'без вычета налога'}`);
    lines.push(`График: ${scheduleTitle()}`, '');
    PERIODS.forEach(({ id, title }) => {
      const p = r.periods[id];
      const count = id === 'shift' ? '' : ` (${shiftsText(p.shifts)})`;
      const detail = state.official ? `, начислено ${money(p.gross)}, НДФЛ ${money(p.tax)}` : '';
      lines.push(`${title}${count}: ${money(p.net)} на руки${detail}`);
    });
    // В числах — неразрывные пробелы: в мессенджерах они мешают, меняем на обычные
    return lines.join('\n').replace(/[\u00a0\u202f]/g, ' ');
  }

  async function copy() {
    const text = summaryText();
    let done = false;
    try {
      await navigator.clipboard.writeText(text);
      done = true;
    } catch (e) {
      // Буфер обмена недоступен (сайт открыт файлом или без https) — запасной способ
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(area);
      area.select();
      try { done = document.execCommand('copy'); } catch (err) { /* не вышло — скажем об этом */ }
      area.remove();
    }
    I.toast(Object.assign(I.message(done ? 'salaryCopied' : 'salaryCopyError'), { id: 'salary-copy', duration: 3000 }));
  }

  // ---------- События ----------
  const step = (name, dir) => setField(name, state[name] + dir * FIELDS[name].step);

  root.addEventListener('input', e => {
    const el = e.target, d = el.dataset;
    if (d.field) setField(d.field, el.value);
    else if (d.time === 'from') { if (el.value) state.from = el.value; }
    else if (d.time === 'to') {
      if (!el.value) return;
      // Конец раньше начала — смена через полночь; совпадает с началом — сутки
      setField('hours', ((toMinutes(el.value) - toMinutes(state.from) + 1440) % 1440 || 1440) / 60);
    }
    else if (el.name === 'salary-job') state.official = el.value === 'official';
    else if (el.name === 'salary-schedule') state.schedule = el.value;
    else if (d.duty) state.missed = state.missed.filter(id => id !== d.duty).concat(el.checked ? [] : [d.duty]);
    else if (d.day) {
      const days = state.days.filter(day => day !== +d.day).concat(el.checked ? [+d.day] : []);
      if (days.length) state.days = days; // хотя бы один рабочий день должен остаться
    }
    else return;
    sync(el.type === 'text' || el.type === 'time' ? el : null);
    update();
  });
  // Поле покинули — приводим введённое к аккуратному виду («2500» → «2 500», «7.5» → «7,5»)
  root.addEventListener('change', () => { sync(); update(); });

  root.addEventListener('keydown', e => {
    const name = e.target.dataset && e.target.dataset.field;
    if (!name || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    step(name, e.key === 'ArrowUp' ? 1 : -1);
    sync();
    update();
  });

  root.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const d = btn.dataset;
    if (d.step) step(d.for, +d.step);
    else if (d.hours) setField('hours', d.hours);
    else if (d.rate) setField('rate', d.rate);
    else if (d.period) state.period = d.period;
    else if ('all' in d) state.missed = [];
    else if ('reset' in d) state = fresh();
    else if ('copy' in d) { copy(); return; }
    else return;
    sync();
    update();
  });

  build();
  sync();
  update();
})();
