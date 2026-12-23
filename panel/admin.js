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
  const {name, login, is_admin:admin} = user;
  return `<div class="person">${ImperialUI.avatar(user)}
    <span><b>${esc(name || login)}</b>${name ? `<small>${esc(login)}</small>` : ''}
    ${admin ? '<span data-slot="badge" data-variant="secondary">Администратор</span>' : ''}</span></div>`;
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
  dialog.querySelectorAll('[data-close], a[href]').forEach(btn => btn.onclick = () => dialog.close());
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

function nameField(user) {
  return `<label>Имя<input data-slot="input" name="name" value="${esc(user?.name)}" required title="" maxlength="100" placeholder="Например, Анна Иванова" autocomplete="off"></label>`;
}

function renameUser(user) {
  modal('Изменить имя', person(user) + nameField(user), 'Сохранить', async fields => {
    await request(ADMIN + 'users/' + user.id, 'PATCH', {name: fields.get('name')});
    notice('Имя изменено');
  });
}

function userForm(user) {
  const edit = Boolean(user);
  modal(edit ? 'Сменить пароль' : 'Создать пользователя', `<div class="stack">
    ${edit ? person(user) : `${nameField()}<label>Логин<input data-slot="input" name="login" required title="" maxlength="64" pattern="\\S+" autocomplete="off">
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
    ['Активность', date(user.last_activity)]
  ]) + `<small>Часовой пояс — ${esc(zone)}</small>
    <div class="stack profile-actions">
      ${userLogs(user.id)}
      <a ${buttonAttrs()} href="#sessions/${user.id}">${icon('monitor-smartphone')}Все сессии пользователя</a>
      ${user.is_admin ? '<p class="hint">Данные администратора задаются в .env на сервере.</p>' :
        `<button ${buttonAttrs()} id="rename" type="button">${icon('pencil')}Изменить имя</button>
         <button ${buttonAttrs()} id="password" type="button">${icon('key-round')}Сменить пароль</button>
         <button ${buttonAttrs(user.active ? 'destructive' : 'outline')} id="access" type="button">${user.active ? icon('user-x') + 'Отключить доступ' : icon('user-check') + 'Вернуть доступ'}</button>`}
    </div>`);
  if (!user.is_admin) {
    $('#rename').onclick = () => renameUser(user);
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
    ${userLogs(s.user_id)}
    <a ${buttonAttrs()} href="#sessions/${s.user_id}">${icon('history')}Все сессии пользователя</a>
    ${s.active ? `<button ${buttonAttrs('destructive')} id="revoke" type="button">${icon('log-out')}Завершить сессию</button>` : ''}
    </div>`);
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
  table($('#records'), ['Пользователь', 'Устройство и IP', 'Вход', 'Активность', 'Сессия'], items, s => [
    person(s),
    `<div class="row">${icon(/iPhone|iOS|Android|mobile|телефон/i.test(s.device) ? 'smartphone' : 'monitor')}
      <span>${esc(s.device)}<small>${esc(s.ip)}</small></span></div>`,
    date(s.login_at), date(s.last_activity), sessionStatus(s)
  ], showSession);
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
    <label class="search" data-slot="input-group">${icon('search')}<input data-slot="input-group-control" type="search" placeholder="Поиск по имени или логину" aria-label="Поиск по имени или логину"></label>
    <small>Часовой пояс — ${esc(zone)}</small></div><div id="records"></div></section>`;
  function show(query) {
    table($('#records'), ['Пользователь', 'Доступ', 'Вход', 'Активность'],
      list.filter(u => u.login.toLowerCase().includes(query) || u.name?.toLowerCase().includes(query)), u => [
        person(u), u.active ? tag('Открыт', true) : tag('Отключён'),
        date(u.last_login), date(u.last_activity)
      ], showUser);
  }
  show('');
  $('.search input').oninput = e => ImperialUI.motion.swap($('#records'), () => show(e.target.value.trim().toLowerCase()));
}

const perPage = 50;
const userLogs = id => `<a ${buttonAttrs()} href="#logs/${id}">${icon('scroll-text')}Действия пользователя</a>`;

function logCaption({action, path, detail, source}, titles) {
  const slug = path.match(/^\/pages\/([^/]+)\.html$/)?.[1];
  const page = titles.get(slug) || path;
  if (source === 'client') {
    if (detail.startsWith('page-')) return titles.get(detail.slice(5)) || page;
    const question = detail.match(/^question-(\d+)$/);
    if (question) return `${page} · Вопрос ${question[1]}`;
    const module = detail.match(/^module-(\d+)$/);
    if (module) return 'Модуль ' + module[1];
  }
  if (['lesson_complete', 'quiz_result', 'checklist', 'page_edit'].includes(action)) {
    return titles.get(detail) || detail || page;
  }
  if (detail) return detail;
  if (path === '/' || path === '/index.html') return 'Главная';
  if (path === '/admin') return 'Управление';
  if (path === '/profile') return 'Личный кабинет';
  if (path === '/news') return 'Новости';
  return page;
}

function showLog(entry, categories, caption) {
  const {label, at, category, path, ip, device, session_id, user_id, source, status} = entry;
  modal('Запись журнала', person(entry) + info([
    ['Действие', esc(label)],
    ...(caption && caption !== path ? [['Подробности', esc(caption)]] : []),
    ['Раздел', esc(categories[category])],
    ['Время', date(at) + ` <small>${esc(zone)}</small>`],
    ['Источник', source === 'server' ? 'Сервер' : 'Браузер'],
    ['Статус', status === 'failed' ? 'Отказ' : 'Выполнено'],
    ['Путь', esc(path)],
    ['Адрес IP', esc(ip)],
    ...(device ? [['Устройство', esc(device)]] : []),
    ...(session_id ? [['Сессия', esc(session_id)]] : [])
  ]) + (user_id ? `<div class="stack profile-actions">${userLogs(user_id)}</div>` : ''));
}

function selectFilter(id, title, placeholder, options, value) {
  return `<select id="${id}" aria-label="${title}"><option value="">${placeholder}</option>
    ${options.map(([key, label]) => `<option value="${esc(key)}" ${String(key) === value ? 'selected' : ''}>${esc(label)}</option>`).join('')}
  </select>`;
}

// Preserve the first log page's highest ID while paging through a live journal.
function records(key, [list, data, materials], filter, start, params) {
  const {items, has_more, categories, actions, action_categories} = data;
  const logs = key === 'logs';
  const next = start + items.length;
  const category = params.get('category');
  const controls = selectFilter('filter', 'Пользователь', 'Все пользователи', list.map(u => [
    u.id, u.name ? `${u.name} · ${u.login}` : u.login
  ]), filter);
  const eventFilters = logs ? selectFilter('category', 'Категория', 'Все категории', Object.entries(categories), category)
    + selectFilter('action', 'Действие', 'Все действия', Object.entries(actions)
      .filter(([id]) => !category || action_categories[id] === category)
      .sort((a, b) => a[1].localeCompare(b[1], 'ru')), params.get('action')) : '';

  function link(offset) {
    const query = new URLSearchParams(params);
    query.delete('limit');
    query.delete('user_id');
    query.set('offset', offset);
    if (logs && items.length && !query.has('until')) query.set('until', items[0].id);
    return esc('#' + key + (filter ? '/' + filter : '') + '?' + query);
  }

  view.innerHTML = `<section data-slot="card" class="panel ${key}">
    <div class="record-filters">${controls}${eventFilters}</div>
    <div id="records"></div><div class="bar bottom">
      <small>Часовой пояс — ${esc(zone)}</small>
      ${start || has_more ? `<div data-slot="button-group" role="group" aria-label="Страницы">
        ${start ? `<a ${buttonAttrs()} href="${link(Math.max(start - perPage, 0))}">${icon('chevron-left')}Назад</a>` : ''}
        ${has_more ? `<a ${buttonAttrs()} href="${link(next)}">Далее${icon('chevron-right')}</a>` : ''}
      </div>` : ''}
    </div></section>`;
  for (const select of view.querySelectorAll('select')) {
    wrapSelect(select);
    select.onchange = () => {
      const query = new URLSearchParams();
      const id = $('#filter').value;
      if (logs && $('#category').value) query.set('category', $('#category').value);
      if (logs && select.id !== 'category' && $('#action').value) query.set('action', $('#action').value);
      location.hash = key + (id ? '/' + id : '') + (query.size ? '?' + query : '');
    };
  }
  if (!logs) return sessionsTable(items);
  const titles = new Map(materials.map(p => [p.slug, p.title]));
  table($('#records'), ['Пользователь', 'Действие', 'Время', 'Адрес IP'], items, e => [
    person(e),
    `<div class="log-action">${esc(e.label)}${e.status === 'failed' ? tag('Отказ', false) : ''}
      <small>${esc(logCaption(e, titles))}</small></div>`,
    date(e.at), esc(e.ip)
  ], entry => showLog(entry, categories, logCaption(entry, titles)));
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
  const tabs = {logs:'Логи', users:'Пользователи', sessions:'Сессии', pages:'Материалы', news:'Новости', settings:'Настройки сайта', catalog:'Данные сайта'};
  const key = Object.hasOwn(tabs, section) ? section : 'users';
  const page = ++pageNumber;
  const editingNews = key === 'news' && /^(new|[1-9]\d*)$/.test(param);
  const heading = editingNews ? (param === 'new' ? 'Новая новость' : 'Редактирование новости')
    : key === 'pages' && param ? 'Редактор страницы' : tabs[key];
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
    document.title = (title || heading) + ' · ' + (title ? tabs[key] : 'Панель управления');
    $('h1').textContent = heading;
    actions.replaceChildren();
    updateTrail(key, tabs, title, login);
  }
  try {
    const filter = /^\d+$/.test(param) ? param : '';
    const queryParams = new URLSearchParams(query);
    const offset = Number(queryParams.get('offset'));
    const start = Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
    const params = new URLSearchParams({limit: perPage, offset: start});
    if (filter) params.set('user_id', filter);
    if (key === 'logs') {
      for (const name of ['category', 'action', 'until']) {
        if (queryParams.get(name)) params.set(name, queryParams.get(name));
      }
    }
    const paged = key === 'sessions' || key === 'logs';
    const status = ['draft', 'published'].includes(queryParams.get('status')) ? queryParams.get('status') : 'all';
    let data;
    if (paged) {
      data = await Promise.all([
        request(ADMIN + 'users'), request(ADMIN + key + '?' + params),
        key === 'logs' ? request(ADMIN + 'pages') : null
      ]);
    } else if (key === 'news') {
      if (!editingNews) data = await request(ADMIN + `news?status=${status}&offset=${start}`);
      else if (param !== 'new') data = await request(ADMIN + 'news/' + param);
    } else {
      const resource = key === 'pages' && param ? 'pages/' + encodeURIComponent(param) : key;
      data = await request(ADMIN + resource);
    }
    if (page !== pageNumber) return;
    const title = editingNews ? data?.title || heading : key === 'pages' && param ? data.title : '';
    const login = paged && filter ? data[0].find(user => String(user.id) === filter)?.login : '';
    openPage(title, login);
    if (key === 'users') {
      actions.innerHTML = refresh + create;
      $('#create').onclick = () => userForm();
    } else if (paged) actions.innerHTML = refresh;
    if ($('#refresh')) $('#refresh').onclick = () => {
      if (key === 'logs' && (start || params.has('until'))) {
        queryParams.delete('offset');
        queryParams.delete('until');
        location.hash = route + (queryParams.size ? '?' + queryParams : '');
      } else render();
    };
    if (key === 'users') users(data);
    if (paged) records(key, data, filter, start, params);
    if (key === 'pages') param ? window.renderArticle(data) : pages(data);
    if (key === 'news') {
      if (editingNews) renderNewsEditor(data);
      else renderNewsList(data, status, start);
    }
    if (key === 'settings') settings(data);
    if (key === 'catalog') catalog(data, param);
    const sectionName = key === 'catalog' ? 'settings' : key === 'pages' && param ? 'editor' : key;
    const target = sectionName === 'editor' && /^[a-z0-9_-]{1,59}$/.test(data.slug) ? 'page-' + data.slug : '';
    document.dispatchEvent(new CustomEvent('imperial:admin-section', {detail:{name:sectionName, target}}));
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
        const target = ['refresh', 'filter', 'category', 'action'].includes(focused) && document.getElementById(focused);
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
