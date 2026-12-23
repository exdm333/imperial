'use strict';

const $ = selector => document.querySelector(selector);
const view = $('#view');
const dialog = $('#account-dialog');
const actions = $('#actions');
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const ADMIN = '/api/admin/';
let pageNumber = 0;
let modified = false;
let currentHash = '';

function esc(text) {
  return String(text ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}
const icon = name => `<i data-lucide="${name}" aria-hidden="true"></i>`;
const icons = () => lucide.createIcons();
const buttonAttrs = (variant = 'outline', size = 'default') =>
  `data-slot="button" data-variant="${variant}" data-size="${size}"`;
const iconButton = (title, symbol, attr = '') =>
  `<button type="button" ${buttonAttrs('ghost', 'icon-sm')} title="${title}" aria-label="${title}" ${attr}>${icon(symbol)}</button>`;
const tag = (text, good) => `<span data-slot="badge" data-variant="${good ? 'outline' : 'secondary'}">${good ? '<span class="status-dot"></span>' : ''}${text}</span>`;
const empty = text => `<div data-slot="empty" class="empty"><span data-slot="empty-media">${icon('inbox')}</span><span data-slot="empty-title">${text}</span></div>`;
const refresh = `<button type="button" ${buttonAttrs()} id="refresh">${icon('refresh-cw')}Обновить</button>`;
const create = `<button type="button" ${buttonAttrs('default')} id="create">${icon('user-plus')}Создать пользователя</button>`;
const save = `<button ${buttonAttrs('default')} type="submit" form="editor">${icon('save')}Сохранить</button>`;

function date(iso) {
  if (!iso) return 'Нет данных';
  const d = new Date(iso);
  return `<time datetime="${esc(iso)}" title="${esc(d.toISOString())}">${d.toLocaleDateString('ru-RU')} <small>${d.toLocaleTimeString('ru-RU')}</small></time>`;
}

function person(user) {
  const {login, is_admin:admin} = user;
  return `<div class="person">${ImperialUI.avatar(user)}
    <span><b>${esc(login)}</b>${admin ? '<span data-slot="badge" data-variant="secondary">Администратор</span>' : ''}</span></div>`;
}

function notice(title, type = 'success', text = '') {
  ImperialUI.notify({id: 'admin', title, text, type, duration: type === 'success' ? 3500 : 6000});
}

function showError(box, title, error) {
  ImperialUI.alert(box, {title, text: error.message, type: 'danger'});
  box.hidden = false;
}

// Surface native field constraints in the form's Alert, including on mobile.
document.addEventListener('invalid', event => {
  const field = event.target;
  const form = field.form;
  const errorBox = form?.querySelector('.error');
  if (!errorBox) return;
  event.preventDefault();
  if (form.querySelector(':invalid') !== field) return;
  const label = field.getAttribute('aria-label') || field.labels?.[0]?.firstChild?.textContent.trim();
  let text = 'Проверьте значение поля.';
  if (field.validity.valueMissing) text = 'Заполните обязательное поле.';
  else if (field.name === 'login') text = 'Укажите логин без пробелов.';
  else if (field.name === 'password') text = 'Укажите пароль длиной от 8 до 256 символов.';
  else if (field.type === 'number') text = field.min && field.max
    ? `Введите целое число от ${field.min} до ${field.max}.` : 'Введите целое число.';
  ImperialUI.alert(errorBox, {type: 'danger', title: label || 'Проверьте данные', text});
  if (!field.hasAttribute('aria-invalid')) {
    field.setAttribute('aria-invalid', 'true');
    field.addEventListener('input', () => {
      field.removeAttribute('aria-invalid');
      errorBox.hidden = true;
    }, {once: true});
  }
  field.focus();
}, true);

async function request(path, method = 'GET', body) {
  const response = await fetch(path, {
    method,
    headers: {'Content-Type': 'application/json', 'X-Requested-With': 'fetch'},
    body: JSON.stringify(body),
    cache: 'no-store'
  });
  const result = await response.json().catch(() => null);
  if (response.status === 401) {
    modified = false;
    location.replace('/login');
  }
  if (!response.ok) {
    const message = result?.detail;
    throw new Error(typeof message === 'string' ? message : 'Не удалось выполнить запрос. Проверьте данные и повторите попытку.');
  }
  return result;
}

function modal(title, content, submitLabel, onSubmit) {
  dialog.innerHTML = `<div class="bar dialog-title" data-slot="dialog-header"><h2 data-slot="dialog-title" id="modal-heading">${esc(title)}</h2>${iconButton('Закрыть', 'x', 'data-close')}</div>
    <form>${content}<div hidden class="error"></div>
      ${submitLabel ? `<div class="actions" data-slot="dialog-footer"><button type="button" ${buttonAttrs()} data-close>Отмена</button>
      <button type="submit" ${buttonAttrs('default')}>${submitLabel}</button></div>` : ''}
    </form>`;
  dialog.querySelectorAll('[data-close]').forEach(btn => btn.onclick = () => dialog.close());
  icons();
  if (!dialog.open) dialog.showModal();
  const form = dialog.querySelector('form');
  form.onsubmit = async event => {
    event.preventDefault();
    if (!onSubmit || !event.submitter) return;
    event.submitter.disabled = true;
    const errorBox = form.querySelector('.error');
    errorBox.hidden = true;
    try {
      if (await onSubmit(new FormData(form)) === false) return;
      dialog.close();
      await render();
    } catch (error) {
      showError(errorBox, 'Не удалось сохранить данные', error);
    } finally {
      event.submitter.disabled = false;
    }
  };
  form.querySelector('input')?.focus();
}

function userForm(user) {
  const edit = Boolean(user);
  modal(edit ? 'Сменить пароль' : 'Создать пользователя', `<div class="stack">
    ${edit ? person(user) : `<label>Логин<input data-slot="input" name="login" required title="" maxlength="64" pattern="\\S+" autocomplete="off">
      <small>Без пробелов, регистр не учитывается</small></label>`}
    <label>${edit ? 'Новый пароль' : 'Пароль'}<input data-slot="input" type="password" name="password" required title="" minlength="8" maxlength="256" autocomplete="new-password">
      <small>От 8 до 256 символов</small></label>
    ${edit ? '<p class="hint">После смены пароля пользователю придётся авторизоваться заново на всех устройствах.</p>' : ''}
    </div>`, edit ? 'Сохранить пароль' : 'Создать', async fields => {
    if (edit && !await ImperialUI.confirm({
      title: 'Сменить пароль?',
      text: `Пользователь ${user.login} выйдет из системы на всех устройствах.`,
      confirm: 'Сменить пароль', cancel: 'Отмена', type: 'danger',
    })) return false;
    await request(ADMIN + (edit ? 'users/' + user.id : 'users'), edit ? 'PATCH' : 'POST', Object.fromEntries(fields));
    notice(edit ? 'Пароль изменён' : 'Пользователь создан');
  });
}

async function confirmAction(button, options, action, success) {
  if (!await ImperialUI.confirm({cancel: 'Отмена', type: 'danger', ...options})) return;
  const errorBox = dialog.querySelector('.error');
  errorBox.hidden = true;
  button.disabled = true;
  try {
    await action();
    dialog.close();
    notice(success);
    await render();
  } catch (error) {
    showError(errorBox, 'Действие не выполнено', error);
  } finally {
    button.disabled = false;
  }
}

function toggleAccess(user) {
  const label = user.active ? 'Отключить доступ' : 'Вернуть доступ';
  return confirmAction($('#access'), {
    title: label + '?',
    text: user.active ? `Все сессии пользователя ${user.login} будут завершены. История входов сохранится.`
      : `Пользователь ${user.login} сможет снова войти на сайт.`,
    type: user.active ? 'danger' : 'info', confirm: label,
  }, () => request(ADMIN + 'users/' + user.id, 'PATCH', {active: !user.active}),
  user.active ? 'Доступ отключён' : 'Доступ восстановлен');
}

function info(rows) {
  return `<dl>${rows.map(([key, value]) => `<div><dt>${key}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}

function showUser(user) {
  modal('Пользователь', person(user) + info([
    ['Доступ', user.active ? tag('Открыт', true) : tag('Отключён')],
    ['Создан', date(user.created_at)],
    ['Последний вход', date(user.last_login)],
    ['Активность', date(user.last_activity)],
    ['Пройдено', esc(user.completed) + ' из ' + esc(user.total)],
    ['Сдано тестов', esc(user.quizzes_passed)],
    ['Всего сессий', esc(user.session_count)]
  ]) + `<small>Часовой пояс — ${esc(zone)}</small>
    <div class="stack profile-actions">
      <a ${buttonAttrs()} href="#sessions/${user.id}">${icon('monitor-smartphone')}Все сессии пользователя</a>
      ${user.is_admin ? '<p class="hint">Данные администратора задаются в .env на сервере.</p>' :
        `<button ${buttonAttrs()} id="password" type="button">${icon('key-round')}Сменить пароль</button>
         <button ${buttonAttrs(user.active ? 'destructive' : 'outline')} id="access" type="button">${user.active ? icon('user-x') + 'Отключить доступ' : icon('user-check') + 'Вернуть доступ'}</button>`}
    </div>`);
  if (!user.is_admin) {
    $('#password').onclick = () => userForm(user);
    $('#access').onclick = () => toggleAccess(user);
  }
}

function showSession(s) {
  modal('Сессия', person(s) + info([
    ['Статус', sessionStatus(s)],
    ['Адрес IP', esc(s.ip)],
    ['Устройство', esc(s.device)],
    ['Вход', date(s.login_at)],
    ['Активность', date(s.last_activity)],
    ['Последний путь', esc(s.path || 'Нет данных')],
    ['Срок действия', date(s.expires_at)],
    ...(s.revoked_at ? [['Завершена', date(s.revoked_at)]] : []),
    ['Часовой пояс', esc(zone)],
    ['User-Agent', `<small>${esc(s.user_agent)}</small>`]
  ]) + `<div class="stack profile-actions">
    <a ${buttonAttrs()} href="#sessions/${s.user_id}">${icon('history')}Все сессии пользователя</a>
    ${s.active ? `<button ${buttonAttrs('destructive')} id="revoke" type="button">${icon('log-out')}Завершить сессию</button>` : ''}
    </div>`);
  dialog.querySelector('a').onclick = () => dialog.close();
  if (s.active) $('#revoke').onclick = () => confirmAction($('#revoke'), {
    title: 'Завершить сессию?', confirm: 'Завершить',
    text: `На устройстве ${s.device} пользователю ${s.login} потребуется войти заново.`,
  }, () => request(ADMIN + 'sessions/' + encodeURIComponent(s.id) + '/revoke', 'POST'),
  'Сессия завершена');
}

function table(container, headers, rows, cells, open) {
  if (!rows.length) {
    container.innerHTML = empty('Нет записей');
  } else {
    container.innerHTML = `<table data-slot="table"><thead data-slot="table-header"><tr>${headers.map(h => `<th scope="col">${h}</th>`).join('')}<th></th></tr></thead>
      <tbody data-slot="table-body">${rows.map((entry, index) => `<tr data-slot="table-row" data-row="${index}">
        ${cells(entry).map((cell, i) => `<td data-slot="table-cell" data-label="${headers[i]}">${cell}</td>`).join('')}
        <td>${iconButton('Подробнее', 'chevron-right')}</td></tr>`).join('')}</tbody></table>`;
  }
  container.onclick = event => {
    const row = event.target.closest('tr[data-row]');
    if (row) open(rows[row.dataset.row]);
  };
  icons();
}

const sessionStatus = s => s.active ? tag('Активна', true) : tag(s.revoked_at ? 'Завершена' : 'Истекла');
function sessionsTable(items) {
  table($('#records'), ['Логин', 'Устройство и IP', 'Вход', 'Активность', 'Сессия'], items, s => [
    person(s),
    `<div class="row">${icon(/iPhone|iOS|Android|mobile|телефон/i.test(s.device) ? 'smartphone' : 'monitor')}
      <span>${esc(s.device)}<small>${esc(s.ip)}</small></span></div>`,
    date(s.login_at), date(s.last_activity), sessionStatus(s)
  ], showSession);
}

let days = 7;
let metric = 'logins';
const displayNumber = n => n.toLocaleString('ru-RU');
const dayLabel = (iso, month = 'short') =>
  new Date(iso + 'T00:00:00Z').toLocaleDateString('ru-RU', {day:'numeric', month, timeZone:'UTC'}).replace('.', '');

function activityChart(data) {
  const box = $('#activity');
  const records = data.daily;
  const max = Math.max(...records.map(d => d[metric]), 1);
  // Whole-number grid ticks remain meaningful even for a single login.
  const intervals = Math.min(max, 4);
  const ceiling = Math.ceil(max / intervals) * intervals;
  const daysCount = records.length;
  const x = i => i / (daysCount - 1) * 100;
  const y = i => 100 - records[i][metric] * 100 / ceiling;
  const points = records.map((_, i) => {
    if (!i) return `M0 ${y(i)}`;
    const mid = (x(i) + x(i - 1)) / 2;
    return `C${mid} ${y(i - 1)},${mid} ${y(i)},${x(i)} ${y(i)}`;
  }).join(' ');
  const labels = Array.from({length:7}, (_, i) => Math.round(i * (daysCount - 1) / 6));
  const diff = data[metric] - data['previous_' + metric];
  if (!box.firstElementChild) {
    box.innerHTML = `<div class="bar"><h2>Активность</h2>
      <div data-slot="button-group" aria-label="Метрика" role="group">
        <button type="button" ${buttonAttrs('outline','sm')} data-metric="logins">Входы</button>
        <button type="button" ${buttonAttrs('outline','sm')} data-metric="users">Пользователи</button>
      </div>
    </div><div class="series"></div>`;
    box.querySelectorAll('[data-metric]').forEach(button => button.onclick = () => {
      if (metric === button.dataset.metric) return;
      metric = button.dataset.metric;
      activityChart(data);
    });
  }
  for (const button of box.querySelectorAll('[data-metric]')) {
    button.setAttribute('aria-pressed', String(metric === button.dataset.metric));
  }
  // Both metrics have the same number of Bézier segments. Interpolate
  // from the displayed curve, even if a previous transition is mid-flight.
  const previous = Array.from(box.querySelectorAll('.plot path'), path => getComputedStyle(path).d);
  const previousY = box.querySelector('.end-point')?.style.top;
  box.querySelector('.series').innerHTML = `
    <div class="chart-total"><strong>${displayNumber(data[metric])}</strong>
      <small><b>${diff > 0 ? '+' : ''}${displayNumber(diff)}</b> к предыдущему периоду</small>
    </div>
    <div class="plot" role="slider" aria-label="Данные по дням, UTC" aria-valuemin="1" aria-valuemax="${daysCount}" tabindex="0">
      ${Array.from({length:intervals + 1}, (_, i) => `<div class="grid-line" style="bottom:${i * 100 / intervals}%">
        <span>${displayNumber(i * ceiling / intervals)}</span></div>`).join('')}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="gold-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="currentColor" stop-opacity=".38"/>
          <stop offset="1" stop-color="currentColor" stop-opacity=".025"/>
        </linearGradient></defs>
        <path fill="url(#gold-fill)" d="${points} L100 100 L0 100 Z"/>
        <path d="${points}" stroke="currentColor" vector-effect="non-scaling-stroke" stroke-width="2.25" fill="none"/>
      </svg>
      <div class="axis">${labels.map(i => `<span style="left:${x(i)}%">${dayLabel(records[i].date)}</span>`).join('')}</div>
      <span class="end-point" style="top:${y(daysCount - 1)}%"></span>
      <div class="guide" aria-hidden="true"><span></span></div>
      <div class="tooltip" aria-hidden="true"></div>
    </div>`;
  const plot = box.querySelector('.plot');
  if (previous.length && previous.every(Boolean)) {
    plot.dataset.morph = '';
    plot.querySelectorAll('path').forEach((path, i) => path.style.setProperty('--previous-path', previous[i]));
    plot.style.setProperty('--previous-y', previousY);
  }
  const guide = plot.querySelector('.guide');
  const tooltip = plot.querySelector('.tooltip');
  let index = -1;
  function show(i, visible = true) {
    const next = Math.max(0, Math.min(i, daysCount - 1));
    if (next === index && tooltip.ariaHidden === String(!visible)) return;
    index = next;
    const point = records[index];
    plot.setAttribute('aria-valuenow', index + 1);
    plot.setAttribute('aria-valuetext', `${dayLabel(point.date,'long')}. Входов — ${point.logins}. Пользователей — ${point.users}`);
    guide.ariaHidden = tooltip.ariaHidden = String(!visible);
    guide.style.left = x(index) + '%';
    guide.firstElementChild.style.top = y(index) + '%';
    tooltip.style.left = x(index) + '%';
    tooltip.classList.toggle('left', x(index) > 50);
    tooltip.innerHTML = `<strong>${dayLabel(point.date,'long')} · UTC</strong>
      <span>Входы <b>${displayNumber(point.logins)}</b></span>
      <span>Пользователи <b>${displayNumber(point.users)}</b></span>`;
  }
  show(daysCount - 1, false);
  plot.onfocus = () => show(index);
  plot.onblur = plot.onpointerleave = () => show(index, false);
  plot.onpointerdown = plot.onpointermove = event => {
    const rect = plot.getBoundingClientRect();
    show(Math.round((event.clientX - rect.left) / rect.width * (daysCount - 1)));
  };
  plot.onkeydown = event => {
    const keys = {ArrowLeft:index - 1, ArrowRight:index + 1, Home:0, End:daysCount - 1};
    if (event.key === 'Escape') show(index, false);
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    show(keys[event.key]);
  };
}

function deviceChart({devices, logins}) {
  const box = $('#devices');
  let offset = 0;
  const arcs = devices.map(({count}, i) => {
    if (!count) return '';
    const share = count / logins * 100;
    const length = share === 100 ? 100 : share - Math.min(1, share / 8);
    const arc = `<circle cx="60" cy="60" r="52" pathLength="100" stroke="var(--series${i})"
      stroke-dasharray="${length} 100" stroke-dashoffset="-${offset}" data-slice="${i}"/>`;
    offset += share;
    return arc;
  });
  box.innerHTML = `<h2>Устройства</h2>
    <div class="breakdown">
      <div class="donut">
        <svg viewBox="0 0 120 120" aria-hidden="true">${arcs.join('')}</svg>
        <div><strong></strong><small></small></div>
      </div>
      <div class="legend">${devices.map(({label,count},i) => `<button type="button" ${buttonAttrs('ghost','sm')} data-device="${i}">
        <span style="background:var(--series${i})"></span>${esc(label)}<b>${displayNumber(count)}</b></button>`).join('')}
      </div>
    </div>`;
  const arcsList = box.querySelectorAll('[data-slice]');
  const total = box.querySelector('strong');
  const label = box.querySelector('small');
  function highlight(index) {
    const item = devices[index];
    const next = item?.label ?? 'Всего входов';
    if (label.textContent === next) return;
    ImperialUI.motion.swap(total.parentElement, () => {
      total.textContent = item ? (item.count / logins).toLocaleString('ru-RU',{style:'percent',maximumFractionDigits:1}) : displayNumber(logins);
      label.textContent = next;
    });
    for (const arc of arcsList) arc.style.opacity = !item || arc.dataset.slice === index ? '1' : '.22';
  }
  highlight();
  for (const control of box.querySelectorAll('[data-slice], [data-device]')) {
    control.onpointerenter = control.onfocus = () => highlight(control.dataset.slice ?? control.dataset.device);
    control.onpointerleave = control.onblur = () => highlight();
  }
}

function overview(stats) {
  const metrics = [
    ['Сотрудники', stats.users, 'users', `С доступом — ${stats.active_users}`],
    ['Онлайн', stats.online, 'activity', 'За 5 минут'],
    ['Входы сегодня', stats.logins_today, 'log-in', 'С 00:00 по UTC'],
    ['Сессии', stats.sessions, 'history', 'За всё время']
  ];
  view.innerHTML = `<section aria-label="Статистика" class="metrics">
    ${metrics.map(([label, count, symbol, note]) => `<div class="metric panel" data-slot="card">
      <div class="row">${label}${icon(symbol)}</div>
      <strong>${displayNumber(count)}</strong><small>${esc(note)}</small></div>`).join('')}
    </section>
    <div class="bar period-row">
      <span>${icon('calendar-days')}<span id="dates"></span></span>
      <select aria-label="Период графиков" id="period">
        ${[7,30,90].map(n => `<option value="${n}" ${n === days ? 'selected' : ''}>За ${n} дней</option>`).join('')}
      </select>
    </div>
    <div id="charts"></div>
    <section data-slot="card" class="panel"><div class="bar" data-slot="card-header"><div><h2>Последние входы</h2><small>Часовой пояс — ${esc(zone)}</small></div>
      <a href="#sessions" ${buttonAttrs('link','sm')}>Все сессии ${icon('arrow-right')}</a></div>
      <div id="records"></div></section>`;
  const period = $('#period');
  function draw(data) {
    const {daily,logins} = data;
    $('#dates').textContent = `${dayLabel(daily[0].date)} – ${dayLabel(daily.at(-1).date)} · UTC`;
    $('#charts').innerHTML = logins ? '<div class="plots"><section id="activity" data-slot="card" class="panel"></section><section id="devices" data-slot="card" class="panel"></section></div>'
      : `<div data-slot="card" class="panel">${empty('В этот период входов не было')}</div>`;
    if (logins) {
      activityChart(data);
      deviceChart(data);
    }
    icons();
  }
  period.onchange = async () => {
    period.disabled = true;
    try {
      const result = await request(ADMIN + 'stats?days=' + period.value);
      if (!period.isConnected) return;
      days = Number(period.value);
      ImperialUI.motion.swap($('#charts'), () => draw(result.analytics));
      ImperialUI.motion.enter($('#dates'));
    } catch (error) {
      period.value = days;
      if (period.isConnected) notice('Не удалось обновить графики', 'danger', error.message);
    } finally { period.disabled = false; }
  };
  if (stats.analytics) draw(stats.analytics);
  sessionsTable(stats.recent);
}
// A native select only displays one line. Keep its menu, focus and keyboard
// handling, and let long user-defined names wrap in the visible value.
function wrapSelect(select) {
  const box = document.createElement('span');
  box.className = 'wrap-select';
  const display = document.createElement('span');
  display.setAttribute('aria-hidden', 'true');
  const update = () => { display.textContent = select.selectedOptions[0]?.textContent || ''; };
  select.replaceWith(box);
  box.append(select, display, lucide.icon('chevron-down'));
  select.addEventListener('change', update);
  update();
  return update;
}

function users(list) {
  view.innerHTML = `<section data-slot="card" class="panel"><div class="bar">
    <label class="search" data-slot="input-group">${icon('search')}<input data-slot="input-group-control" type="search" placeholder="Поиск по логину" aria-label="Поиск по логину"></label>
    <small>Часовой пояс — ${esc(zone)}</small></div><div id="records"></div></section>`;
  function show(query) {
    table($('#records'), ['Логин', 'Доступ', 'Вход', 'Активность', 'Сессий'],
      list.filter(u => u.login.toLowerCase().includes(query)), u => [
        person(u), u.active ? tag('Открыт', true) : tag('Отключён'),
        date(u.last_login), date(u.last_activity), esc(u.session_count)
      ], showUser);
  }
  show('');
  $('.search input').oninput = e => ImperialUI.motion.swap($('#records'), () => show(e.target.value.trim().toLowerCase()));
}

function sessions(list, data, filter, start) {
  const base = '#sessions' + (filter ? '/' + filter : '');
  const next = start + data.items.length;
  view.innerHTML = `<section data-slot="card" class="panel"><div class="bar">
    <select aria-label="Пользователь" id="filter"><option value="">Все пользователи</option>
      ${list.map(u => `<option value="${u.id}" ${String(u.id) === filter ? 'selected' : ''}>${esc(u.login)}</option>`).join('')}
    </select><small>Часовой пояс — ${esc(zone)}</small>
    </div><div id="records"></div><div class="bar bottom">
      <span class="hint">${data.total ? `${start + 1}–${next} из ${data.total}` : 'Сессий пока нет'}</span>
      <div data-slot="button-group" role="group" aria-label="Страницы сессий">
      ${start ? `<a ${buttonAttrs()} href="${base}?offset=${Math.max(start - 50, 0)}">${icon('chevron-left')}Назад</a>` : ''}
      ${next < data.total ? `<a ${buttonAttrs()} href="${base}?offset=${next}">Далее${icon('chevron-right')}</a>` : ''}
      </div></div></section>`;
  wrapSelect($('#filter'));
  $('#filter').onchange = e => { location.hash = 'sessions' + (e.target.value ? '/' + e.target.value : ''); };
  sessionsTable(data.items);
}

function pages(list) {
  const groups = [...new Set(list.map(p => p.group))];
  view.innerHTML = `<section data-slot="card" class="panel"><div class="bar">
    <label class="search" data-slot="input-group">${icon('search')}<input data-slot="input-group-control" type="search" placeholder="Поиск по названию" aria-label="Поиск по названию"></label>
    <select aria-label="Раздел" id="group"><option value="">Все разделы</option>
      ${groups.map(group => `<option>${esc(group)}</option>`).join('')}</select>
    </div><div id="records"></div></section>`;
  function show() {
    const query = $('.search input').value.trim().toLowerCase();
    const group = $('#group').value;
    const matches = list.filter(p => (!group || p.group === group) &&
      (p.title.toLowerCase().includes(query) || p.slug.includes(query)));
    $('#records').innerHTML = matches.map(p => `<a class="material" data-slot="item" href="#pages/${encodeURIComponent(p.slug)}">
      ${icon('file-text')}<b>${esc(p.title)}</b><span data-slot="badge" data-variant="secondary">${esc(p.group)}</span>${icon('pencil')}</a>`).join('') || empty('Нет подходящих страниц');
    icons();
  }
  wrapSelect($('#group'));
  const filter = () => ImperialUI.motion.swap($('#records'), show);
  $('.search input').oninput = filter;
  $('#group').onchange = filter;
  show();
}

function bindEditor(resource, version, values) {
  const form = $('#editor');
  form.oninput = () => { modified = true; };
  form.onsubmit = async event => {
    event.preventDefault();
    const errorBox = form.querySelector('.error');
    const saveButton = $('[form=editor]');
    errorBox.hidden = true;
    saveButton.disabled = true;
    const currentPage = pageNumber;
    try {
      const payload = values(form);
      if ([payload.name, payload.brand, payload.description, payload.title].some(text => text && /[<>"]/.test(text))) {
        throw new Error('В названиях и описании используйте кавычки «». Уберите знаки < и > и прямые двойные кавычки.');
      }
      form.inert = true;
      const result = await request(ADMIN + resource, 'PUT', {...payload, version});
      if (pageNumber !== currentPage) return;
      if (resource === 'settings') {
        setBrand(result.brand);
        window.dispatchEvent(new CustomEvent('site-settings', {detail:result}));
      }
      modified = false;
      notice('Изменения сохранены');
      await render();
    } catch (error) {
      showError(errorBox, 'Не удалось сохранить изменения', error);
      errorBox.scrollIntoView({block: 'center'});
    } finally {
      saveButton.disabled = false;
      form.inert = false;
    }
  };
}

function settings(s) {
  actions.innerHTML = `<a ${buttonAttrs()} href="#catalog">${icon('braces')}Данные сайта</a>${save}`;
  view.innerHTML = `<form id="editor" class="stack">
    <div hidden class="error"></div>
    <div data-slot="card" class="panel padded stack">
      <h2>О сайте</h2>
      <div class="columns">
        <label>Название сайта<input data-slot="input" name="name" maxlength="100" required title=""></label>
        <label>Бренд в шапке<input data-slot="input" name="brand" maxlength="100" required title=""></label>
      </div>
      <label>Описание на главной<textarea data-slot="textarea" name="description" rows="3" maxlength="500" required title=""></textarea></label>
    </div>
    <div data-slot="card" class="panel padded stack">
      <h2>Страница входа</h2>
      <div class="columns">
        <label>Заголовок<input data-slot="input" name="login_heading" maxlength="100" required title=""></label>
        <label>Кнопка входа<input data-slot="input" name="login_button" maxlength="100" required title=""></label>
      </div>
      <label>Подсказка сотруднику<textarea data-slot="textarea" name="login_hint" rows="2" maxlength="200" required title=""></textarea></label>
    </div>
    <div data-slot="card" class="panel padded stack">
      <h2>Подписи и нижняя часть сайта</h2>
      <div class="columns">
        <label>Пункт меню модулей<input data-slot="input" name="nav_modules" maxlength="100" required title=""></label>
        <label>Пункт меню справочника<input data-slot="input" name="nav_reference" maxlength="100" required title=""></label>
        <label>Пункт меню инструментов<input data-slot="input" name="nav_tools" maxlength="100" required title=""></label>
        <label>Подпись над текущим занятием<input data-slot="input" name="site_badge" maxlength="100" required title=""></label>
        <label>Поиск на главной<input data-slot="input" name="search_label" maxlength="100" required title=""></label>
        <label>Заголовок прогресса<input data-slot="input" name="progress_label" maxlength="100" required title=""></label>
        <label>Кнопка первого урока<input data-slot="input" name="start_label" maxlength="100" required title=""></label>
        <label>Кнопка продолжения<input data-slot="input" name="continue_label" maxlength="100" required title=""></label>
        <label>Подпись рядом с брендом<input data-slot="input" name="footer_note" maxlength="200"></label>
      </div>
      <label>Описание внизу страницы<textarea data-slot="textarea" name="footer_text" rows="2" maxlength="500"></textarea></label>
    </div>
    <div data-slot="card" class="panel padded stack">
      <h2>Интерфейс</h2>
      <div class="columns">
        <label>Тема по умолчанию<select name="theme"><option value="auto">Системная</option><option value="dark">Тёмная</option><option value="light">Светлая</option></select></label>
        <label>Шрифт<select name="font"><option value="system">Inter</option><option value="sans">Без засечек</option><option value="serif">С засечками</option></select></label>
      </div>
      <div class="columns colors">
        <label>Акцент<span data-slot="input-group"><input data-slot="input-group-control" type="color" name="accent"><span id="accent"></span></span></label>
        <label>Фон светлой темы<span data-slot="input-group"><input data-slot="input-group-control" type="color" name="light_background"><span id="light_background"></span></span></label>
        <label>Фон тёмной темы<span data-slot="input-group"><input data-slot="input-group-control" type="color" name="background"><span id="background"></span></span></label>
      </div>
      <label>Скругление углов<span class="row"><input type="range" min="0" max="40" name="radius"><span id="radius"></span></span></label>
      <small>Пример цветов тёмной темы и шрифта</small>
      <div class="sample"><strong></strong><p></p><span ${buttonAttrs('default')}>Начать обучение</span></div>
    </div>
    <a data-slot="card" class="panel padded material" href="#catalog">${icon('braces')}<b>Данные сайта</b><small>Курс, график, контакты, уведомления и сертификаты</small>${icon('chevron-right')}</a>
  </form>`;
  const form = $('#editor');
  for (const field of form.elements) field.value = s[field.name];
  function update() {
    const fields = Object.fromEntries(new FormData(form));
    const box = $('.sample');
    box.style.background = fields.background;
    box.style.fontFamily = {system:'Inter, system-ui, sans-serif', sans:'Arial, sans-serif', serif:'Georgia, serif'}[fields.font];
    box.style.borderRadius = fields.radius + 'px';
    $('.sample span').style.background = fields.accent;
    const [r,g,b] = fields.accent.slice(1).match(/../g).map(hex => parseInt(hex, 16));
    $('.sample span').style.color = r * 299 + g * 587 + b * 114 > 145000 ? '#181f28' : '#fff';
    $('.sample span').style.borderRadius = fields.radius + 'px';
    $('.sample strong').textContent = fields.name;
    $('.sample p').textContent = fields.description;
    $('#radius').textContent = fields.radius + ' px';
    $('#accent').textContent = fields.accent.toUpperCase();
    $('.sample span').textContent = fields.start_label;
    $('#light_background').textContent = fields.light_background.toUpperCase();
    $('#background').textContent = fields.background.toUpperCase();
  }
  update();
  form.addEventListener('input', update);
  bindEditor('settings', s.version, form => ({...Object.fromEntries(new FormData(form)), radius: Number(form.elements.radius.value)}));
}

function catalog({data, version}, initial) {
  const sections = {
    shift:'График смены', passPercent:'Проходной балл', modules:'Учебные модули', reference:'Справочник',
    tools:'Инструменты', linkGroups:'Полезные ссылки', contacts:'Контакты', messages:'Уведомления',
    salary:'Расчёт зарплаты', certificate:'Сертификат', announcements:'Объявления',
    practice:'Ситуации у стойки'
  };
  const hints = {
    shift:'Время в формате ЧЧ:ММ. arrival — приход, opening — открытие, returns — сбор возвратов.',
    passPercent:'Укажите целое число от 1 до 100 без кавычек и знака процента.',
    contacts:'Пример списка контактов — [{"title":"Руководитель","text":"Старший смены","url":"tel:+70000000000"}]. Поле url можно опустить.',
    practice:'Для каждой ситуации заполните реплику клиента (quote), от 2 до 6 вариантов (replies), номер верного варианта (answer, начиная с 1) и объяснение (why). Чтобы скрыть раздел, сохраните пустой список [].',
    announcements:'Пример — [{"id":"notice-1","title":"Смена","text":"Проверьте новый график"}]. Для повторного показа измените id.',
    messages:'Оставьте подстановки {lesson} и {next} там, где должны появиться названия уроков.',
    certificate:'Сайт подставит имя и баллы сотрудника вместо {name} и {score}.',
    salary:'rate — ставка за полную смену, shiftHours — длительность смены в часах, tax — налог в процентах.'
  };
  actions.innerHTML = `<a href="#settings" ${buttonAttrs()}>${icon('arrow-left')}Настройки сайта</a>${save}`;
  view.innerHTML = `<form id="editor" data-slot="card" class="panel padded stack"><h2>Данные сайта</h2>
    <p class="hint">Редактируйте значения в формате JSON. Сохраняйте названия ключей и идентификаторы страниц slug. Текст самих уроков можно менять в разделе «Материалы».</p>
    <div hidden class="error"></div>
    <label>Раздел<select id="field">${Object.keys(data).map(key =>
      `<option value="${esc(key)}">${esc(sections[key] || key)}</option>`).join('')}</select></label>
    <div class="stack" id="catalog-section"><p id="field-hint" class="hint"></p><label id="json"></label></div></form>`;
  const entries = new Map(Object.entries(data).map(([k, v]) => [k, JSON.stringify(v, null, 2)]));
  const select = $('#field');
  if (entries.has(initial)) select.value = initial;
  function show() {
    const key = select.value;
    $('#field-hint').textContent = hints[key] || '';
    $('#field-hint').hidden = !hints[key];
    $('#json').innerHTML = `${esc(key)}<textarea data-slot="textarea" class="code" spellcheck="false"></textarea>`;
    const area = $('#json textarea');
    area.value = entries.get(key);
    area.oninput = () => entries.set(key, area.value);
  }
  show();
  select.oninput = e => e.stopPropagation();
  select.onchange = () => ImperialUI.motion.swap($('#catalog-section'), show);
  bindEditor('catalog', version, () => {
    const result = {};
    for (const [k,v] of entries) {
      try { result[k] = JSON.parse(v); }
      catch (error) {
        select.value = k;
        show();
        throw new Error(`Ошибка JSON в разделе «${sections[k] || k}». ${error.message}`);
      }
    }
    return {data: result};
  });
}

function leaveEditor(title) {
  return ImperialUI.confirm({
    title, text: 'Изменения будут потеряны. Чтобы их сохранить, вернитесь к редактированию.',
    confirm: 'Не сохранять', cancel: 'Вернуться', type: 'danger',
  });
}

function updateTrail(key, tabs, pageTitle, filterLogin) {
  const items = [];
  if (key !== 'overview') items.push({label: tabs.overview, href: '#overview'});
  if (key === 'catalog') items.push({label: tabs.settings, href: '#settings'});
  const detail = pageTitle || filterLogin;
  if (detail) items.push({label: tabs[key], href: '#' + key});
  items.push({label: detail || tabs[key]});
  ImperialUI.breadcrumb($('#trail'), items);
}

async function render() {
  if (modified && !await leaveEditor('Перейти без сохранения?')) {
    history.replaceState(null, '', currentHash || '/admin');
    return;
  }
  modified = false;
  currentHash = location.hash;
  const [route, query] = currentHash.slice(1).split('?');
  const [section, param = ''] = route.split('/');
  const tabs = {overview:'Обзор', users:'Пользователи', sessions:'Сессии', pages:'Материалы', settings:'Настройки сайта', catalog:'Данные сайта'};
  const key = Object.hasOwn(tabs, section) ? section : 'overview';
  const page = ++pageNumber;
  const heading = key === 'pages' && param ? 'Редактор страницы' : tabs[key];
  const activeSection = key === 'catalog' ? 'settings' : key;
  for (const link of document.querySelectorAll('#sidebar nav a')) {
    if (link.hash === '#' + activeSection) {
      link.setAttribute('aria-current', 'page');
      link.scrollIntoView({block:'nearest', inline:'nearest'});
    } else link.removeAttribute('aria-current');
  }
  if (mobileNav.matches) setNav(false);
  dialog.close();
  // Keep the current layout until the matching response arrives. Older
  // responses cannot replace a newer route, even during a rapid tab switch.
  const focused = document.activeElement.id;
  view.inert = actions.inert = true;
  view.setAttribute('aria-busy', 'true');
  function openPage(title, login) {
    window.scrollTo(0,0);
    document.title = title ? title + ' · Материалы' : heading + ' · Панель управления';
    $('h1').textContent = heading;
    $('#eyebrow').hidden = key !== 'overview';
    $('#eyebrow').textContent = new Date().toLocaleDateString('ru-RU', {
      weekday:'long', day:'numeric', month:'long', year:'numeric'
    });
    actions.replaceChildren();
    updateTrail(key, tabs, title, login);
  }
  try {
    const filter = /^\d+$/.test(param) ? param : '';
    const offset = Number(new URLSearchParams(query).get('offset')) || 0;
    const start = Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
    const resource = key === 'overview' ? 'stats?days=' + days : key === 'pages' && param
      ? 'pages/' + encodeURIComponent(param) : key;
    const data = key === 'sessions' ? await Promise.all([
      request(ADMIN + 'users'),
      request(ADMIN + `sessions?limit=50&offset=${start}` + (filter ? '&user_id=' + filter : ''))
    ]) : await request(ADMIN + resource);
    if (page !== pageNumber) return;
    const title = key === 'pages' && param ? data.title : '';
    const login = key === 'sessions' && filter ? data[0].find(user => String(user.id) === filter)?.login : '';
    openPage(title, login);
    if (key === 'overview' || key === 'users') {
      actions.innerHTML = refresh + create;
      $('#create').onclick = () => userForm();
    } else if (key === 'sessions') actions.innerHTML = refresh;
    if ($('#refresh')) $('#refresh').onclick = render;
    if (key === 'overview') overview(data);
    if (key === 'users') users(data);
    if (key === 'sessions') sessions(...data, filter, start);
    if (key === 'pages') param ? window.renderArticle(data) : pages(data);
    if (key === 'settings') settings(data);
    if (key === 'catalog') catalog(data, param);
    icons();
  } catch (error) {
    if (page !== pageNumber) return;
    openPage();
    actions.innerHTML = refresh;
    $('#refresh').onclick = render;
    view.innerHTML = '<div class="error"></div>';
    showError(view.firstElementChild, 'Не удалось загрузить раздел', error);
    icons();
  } finally {
    if (page === pageNumber) {
      view.removeAttribute('aria-busy');
      view.inert = actions.inert = false;
      ImperialUI.motion.enter($('main > header'));
      ImperialUI.motion.enter(view);
      if (page > 1 && document.activeElement === document.body) {
        const target = ['refresh', 'filter'].includes(focused) && document.getElementById(focused);
        (target || $('h1')).focus({preventScroll:true});
      }
    }
  }
}

const mobileNav = matchMedia('(max-width: 1000px)');
function setNav(open) {
  document.body.classList.toggle('nav-open', open);
  $('#toggle-nav').setAttribute('aria-expanded', open);
  $('#sidebar').inert = !open && mobileNav.matches;
  $('main').inert = $('.top').inert = open && mobileNav.matches;
}
function toggleNav() {
  document.body.classList.add('nav-motion');
  const open = !document.body.classList.contains('nav-open');
  setNav(open);
  if (mobileNav.matches) (open ? $('#sidebar nav [aria-current]') : $('#toggle-nav'))?.focus();
}
setNav(!mobileNav.matches);
mobileNav.onchange = () => {
  document.body.classList.remove('nav-motion');
  setNav(!mobileNav.matches);
};
$('#toggle-nav').onclick = $('#close-nav').onclick = $('.backdrop').onclick = toggleNav;
$('#sidebar').onclick = event => {
  if (mobileNav.matches && event.target.closest('a')) setNav(false);
};
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && mobileNav.matches && document.body.classList.contains('nav-open')) toggleNav();
});

$('#logout').onclick = async () => {
  if (modified && !await leaveEditor('Выйти без сохранения?')) return;
  try {
    await request('/api/logout', 'POST');
    modified = false;
    if (window.BroadcastChannel) new BroadcastChannel('imperial-auth').postMessage('logout');
    location.replace('/login');
  } catch (error) {
    notice('Не удалось выйти', 'danger', error.message);
  }
};
document.addEventListener('click', async event => {
  if (!modified || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest('a[href]');
  if (!link || link.target || link.href === location.href) return;
  event.preventDefault();
  const title = link.pathname === location.pathname ? 'Перейти без сохранения?' : 'Перейти на сайт без сохранения?';
  if (await leaveEditor(title)) {
    modified = false;
    location.assign(link.href);
  }
});
window.addEventListener('beforeunload', e => {
  if (!modified) return;
  e.preventDefault();
  e.returnValue = true;
});
window.addEventListener('hashchange', render);
function setBrand(value) {
  const words = value.trim().split(/\s+/);
  const accent = words.length > 1 ? words.pop() : '';
  $('#brand').innerHTML = esc(words.join(' ')) + ' <span>' + esc(accent) + '</span>';
  $('#monogram').innerHTML = esc(words[0].slice(0, 1)) + '<span>' + esc(accent.slice(0, 1)) + '</span>';
}
setBrand(window.accountProfile.site.brand);
$('#admin-avatar').innerHTML = ImperialUI.avatar(window.accountProfile.user);
$('#login').textContent = window.accountProfile.user.login;
render();
