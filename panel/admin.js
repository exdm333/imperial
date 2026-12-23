'use strict';

const $ = selector => document.querySelector(selector);
const view = $('#view');
const dialog = $('dialog');
const actions = $('#actions');
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const ADMIN = '/api/admin/';
let pageNumber = 0;
let modified = false;
let currentHash = '';
let noticeTimer;

function esc(text) {
  return String(text ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}
const icon = name => `<i data-lucide="${name}" aria-hidden="true"></i>`;
const icons = () => lucide.createIcons();
const iconButton = (title, symbol, attr = '') =>
  `<button type="button" class="icon" title="${title}" aria-label="${title}" ${attr}>${icon(symbol)}</button>`;
const tag = (text, good) => `<span class="tag${good ? ' good' : ''}">${text}</span>`;
const empty = text => `<div class="empty">${icon('inbox')}${text}</div>`;
const refresh = `<button type="button" class="btn" id="refresh">${icon('refresh-cw')}Обновить</button>`;
const create = `<button type="button" class="btn primary" id="create">${icon('user-plus')}Создать пользователя</button>`;
const save = `<button class="btn primary" type="submit" form="editor">${icon('save')}Сохранить</button>`;

function date(iso) {
  if (!iso) return 'Нет данных';
  const d = new Date(iso);
  return `<time datetime="${esc(iso)}" title="${esc(d.toISOString())}">${d.toLocaleDateString('ru-RU')} <small>${d.toLocaleTimeString('ru-RU')}</small></time>`;
}

function person(login, admin) {
  return `<div class="person"><span class="avatar" aria-hidden="true">${esc(login.slice(0, 1).toUpperCase())}</span>
    <span><b>${esc(login)}</b>${admin ? '<small>Администратор</small>' : ''}</span></div>`;
}

function notice(message) {
  const box = $('#notice');
  clearTimeout(noticeTimer);
  box.innerHTML = icon('check-circle') + esc(message);
  box.hidden = false;
  icons();
  noticeTimer = setTimeout(() => { box.hidden = true; }, 3500);
}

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

function modal(title, content, submitLabel, onSubmit, danger = false) {
  dialog.innerHTML = `<div class="bar dialog-title"><h2 id="modal-heading">${esc(title)}</h2>${iconButton('Закрыть', 'x', 'data-close')}</div>
    <form>${content}<p role="alert" class="error"></p>
      ${submitLabel ? `<div class="actions"><button type="button" class="btn" data-close>Отмена</button>
      <button type="submit" class="btn ${danger ? 'danger' : 'primary'}">${submitLabel}</button></div>` : ''}
    </form>`;
  dialog.querySelectorAll('[data-close]').forEach(btn => btn.onclick = () => dialog.close());
  icons();
  if (!dialog.open) dialog.showModal();
  const form = dialog.querySelector('form');
  form.onsubmit = async event => {
    event.preventDefault();
    event.submitter.disabled = true;
    try {
      await onSubmit(new FormData(form));
      dialog.close();
      await render();
    } catch (error) {
      form.querySelector('.error').textContent = error.message;
    } finally {
      event.submitter.disabled = false;
    }
  };
  form.querySelector('input')?.focus();
}

function userForm(user) {
  const edit = Boolean(user);
  modal(edit ? 'Сменить пароль' : 'Создать пользователя', `<div class="stack">
    ${edit ? person(user.login) : `<label>Логин<input name="login" required maxlength="64" pattern="\\S+" autocomplete="off">
      <small>Без пробелов, регистр не учитывается</small></label>`}
    <label>${edit ? 'Новый пароль' : 'Пароль'}<input type="password" name="password" required minlength="8" maxlength="256" autocomplete="new-password">
      <small>От 8 до 256 символов</small></label>
    ${edit ? '<p class="hint">После смены пароля пользователю придётся авторизоваться заново на всех устройствах.</p>' : ''}
    </div>`, edit ? 'Сохранить пароль' : 'Создать', async fields => {
    await request(ADMIN + (edit ? 'users/' + user.id : 'users'), edit ? 'PATCH' : 'POST', Object.fromEntries(fields));
    notice(edit ? 'Пароль изменён' : 'Пользователь создан');
  });
}

function toggleAccess(user) {
  const label = user.active ? 'Отключить доступ' : 'Вернуть доступ';
  modal(label + '?', person(user.login) + (user.active
    ? 'Все сессии будут завершены. История входов сохранится.'
    : 'Пользователь сможет снова войти на сайт.'), label, async () => {
    await request(ADMIN + 'users/' + user.id, 'PATCH', {active: !user.active});
    notice(user.active ? 'Доступ отключён' : 'Доступ восстановлен');
  }, user.active);
}

function info(rows) {
  return `<dl>${rows.map(([key, value]) => `<div><dt>${key}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}

function showUser(user) {
  modal('Пользователь', person(user.login, user.is_admin) + info([
    ['Доступ', user.active ? tag('Открыт', true) : tag('Отключён')],
    ['Создан', date(user.created_at)],
    ['Последний вход', date(user.last_login)],
    ['Активность', date(user.last_activity)],
    ['Пройдено', esc(user.completed) + ' из ' + esc(user.total)],
    ['Сдано тестов', esc(user.quizzes_passed)],
    ['Всего сессий', esc(user.session_count)]
  ]) + `<small>Часовой пояс — ${esc(zone)}</small>
    <div class="stack profile-actions">
      <a class="btn" href="#sessions/${user.id}">${icon('monitor-smartphone')}Все сессии пользователя</a>
      ${user.is_admin ? '<p class="hint">Данные администратора задаются в .env на сервере.</p>' :
        `<button class="btn" id="password" type="button">${icon('key-round')}Сменить пароль</button>
         <button class="btn" id="access" type="button">${user.active ? icon('user-x') + 'Отключить доступ' : icon('user-check') + 'Вернуть доступ'}</button>`}
    </div>`);
  if (!user.is_admin) {
    $('#password').onclick = () => userForm(user);
    $('#access').onclick = () => toggleAccess(user);
  }
}

function showSession(s) {
  modal('Сессия', person(s.login) + info([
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
    <a class="btn" href="#sessions/${s.user_id}">${icon('history')}Все сессии пользователя</a>
    ${s.active ? `<button class="btn danger" id="revoke" type="button">${icon('log-out')}Завершить сессию</button>` : ''}
    </div>`);
  dialog.querySelector('a').onclick = () => dialog.close();
  if (s.active) $('#revoke').onclick = () => modal('Завершить сессию?',
    `На устройстве ${esc(s.device)} пользователю ${esc(s.login)} потребуется войти заново.`,
    'Завершить', async () => {
      await request(ADMIN + 'sessions/' + encodeURIComponent(s.id) + '/revoke', 'POST');
      notice('Сессия завершена');
    }, true);
}

function table(container, headers, rows, cells, open) {
  if (!rows.length) {
    container.innerHTML = empty('Нет записей');
  } else {
    container.innerHTML = `<table><thead><tr>${headers.map(h => `<th scope="col">${h}</th>`).join('')}<th></th></tr></thead>
      <tbody>${rows.map((entry, index) => `<tr data-row="${index}">
        ${cells(entry).map((cell, i) => `<td data-label="${headers[i]}">${cell}</td>`).join('')}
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
    person(s.login),
    `<div class="row">${icon(/iPhone|iOS|Android|mobile|телефон/i.test(s.device) ? 'smartphone' : 'monitor')}
      <span>${esc(s.device)}<small>${esc(s.ip)}</small></span></div>`,
    date(s.login_at), date(s.last_activity), sessionStatus(s)
  ], showSession);
}

function overview(stats) {
  const metrics = [
    ['Сотрудники', stats.users, 'users', `С доступом — ${stats.active_users}`],
    ['Онлайн', stats.online, 'activity', 'За последние 5 минут'],
    ['Входы сегодня', stats.logins_today, 'log-in', 'С 00:00 по UTC'],
    ['Сессии', stats.sessions, 'history', 'За всё время']
  ];
  view.innerHTML = `<section aria-label="Статистика" class="metrics">
    ${metrics.map(([label, count, symbol, note]) => `<div class="metric">
      <div class="row">${label}<span class="emblem">${icon(symbol)}</span></div>
      <strong>${esc(count)}</strong><small>${esc(note)}</small></div>`).join('')}
    </section>
    <section class="panel"><div class="bar"><div><h2>Последние входы</h2><small>Часовой пояс — ${esc(zone)}</small></div>
      <a href="#sessions" class="text-link">Все сессии ${icon('arrow-right')}</a></div>
      <div id="records"></div></section>`;
  sessionsTable(stats.recent);
}

function users(list) {
  view.innerHTML = `<section class="panel"><div class="bar">
    <label class="search">${icon('search')}<input type="search" placeholder="Поиск по логину" aria-label="Поиск по логину"></label>
    <small>Часовой пояс — ${esc(zone)}</small></div><div id="records"></div></section>`;
  function show(query) {
    table($('#records'), ['Логин', 'Доступ', 'Вход', 'Активность', 'Сессий'],
      list.filter(u => u.login.toLowerCase().includes(query)), u => [
        person(u.login, u.is_admin), u.active ? tag('Открыт', true) : tag('Отключён'),
        date(u.last_login), date(u.last_activity), esc(u.session_count)
      ], showUser);
  }
  show('');
  $('.search input').oninput = e => show(e.target.value.trim().toLowerCase());
}

function sessions(list, data, filter, start) {
  const base = '#sessions' + (filter ? '/' + filter : '');
  const next = start + data.items.length;
  view.innerHTML = `<section class="panel"><div class="bar">
    <select aria-label="Пользователь" id="filter"><option value="">Все пользователи</option>
      ${list.map(u => `<option value="${u.id}" ${String(u.id) === filter ? 'selected' : ''}>${esc(u.login)}</option>`).join('')}
    </select><small>Часовой пояс — ${esc(zone)}</small>
    </div><div id="records"></div><div class="bar bottom">
      <span class="hint">${data.total ? `${start + 1}–${next} из ${data.total}` : 'Сессий пока нет'}</span>
      <div class="actions">
      ${start ? `<a class="btn" href="${base}?offset=${Math.max(start - 50, 0)}">${icon('chevron-left')}Назад</a>` : ''}
      ${next < data.total ? `<a class="btn" href="${base}?offset=${next}">Далее${icon('chevron-right')}</a>` : ''}
      </div></div></section>`;
  $('#filter').onchange = e => { location.hash = 'sessions' + (e.target.value ? '/' + e.target.value : ''); };
  sessionsTable(data.items);
}

function pages(list) {
  const groups = [...new Set(list.map(p => p.group))];
  view.innerHTML = `<section class="panel"><div class="bar">
    <label class="search">${icon('search')}<input type="search" placeholder="Поиск по названию" aria-label="Поиск по названию"></label>
    <select aria-label="Раздел" id="group"><option value="">Все разделы</option>
      ${groups.map(group => `<option>${esc(group)}</option>`).join('')}</select>
    </div><div id="records"></div></section>`;
  function show() {
    const query = $('.search input').value.trim().toLowerCase();
    const group = $('#group').value;
    const matches = list.filter(p => (!group || p.group === group) &&
      (p.title.toLowerCase().includes(query) || p.slug.includes(query)));
    $('#records').innerHTML = matches.map(p => `<a class="material" href="#pages/${encodeURIComponent(p.slug)}">
      ${icon('file-text')}<b>${esc(p.title)}</b><small>${esc(p.group)}</small>${icon('pencil')}</a>`).join('') || empty('Нет подходящих страниц');
    icons();
  }
  $('.search input').oninput = show;
  $('#group').onchange = show;
  show();
}

function bindEditor(resource, version, values) {
  const form = $('#editor');
  form.oninput = () => { modified = true; };
  form.onsubmit = async event => {
    event.preventDefault();
    const errorBox = form.querySelector('.error');
    const saveButton = $('[form=editor]');
    errorBox.textContent = '';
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
      if (resource === 'settings' || resource === 'pages/index') {
        $('#brand').textContent = result.name ?? result.title;
      }
      modified = false;
      notice('Изменения сохранены');
      await render();
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.scrollIntoView({block: 'center'});
    } finally {
      saveButton.disabled = false;
      form.inert = false;
    }
  };
}

// A template is inert. Keep the actual lesson markup out of the admin document.
function parseLesson(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  return template;
}

function editText(source, target) {
  const template = parseLesson(source.value);
  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
  const labels = {H1:'Заголовок', H2:'Раздел', H3:'Подраздел', H4:'Подзаголовок',
    BUTTON:'Кнопка', A:'Ссылка', B:'Выделение', LI:'Пункт списка', TH:'Столбец', TD:'Ячейка'};
  const nodes = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.data.trim() && !node.parentElement?.closest('style, script, svg, noscript')) nodes.push(node);
  }
  target.innerHTML = nodes.map((node, i) => {
    const el = node.parentElement;
    const label = el?.closest('.quiz-option') ? 'Ответ' : el?.matches('.quiz-question') ? 'Вопрос' : labels[el?.tagName] || 'Текст';
    return `<label><small>${i + 1} · ${label}</small>
      <textarea rows="${Math.min(8, Math.ceil(node.data.trim().length / 70))}">${esc(node.data.trim())}</textarea></label>`;
  }).join('') || empty('Для добавления текста откройте HTML');
  target.querySelectorAll('textarea').forEach((input, i) => {
    const node = nodes[i];
    const left = node.data.match(/^\s*/)[0];
    const right = node.data.match(/\s*$/)[0];
    input.oninput = () => {
      node.data = left + input.value + right;
      source.value = template.innerHTML;
    };
  });
}

// Preview only inert typography. No URLs, images, forms or scripts from the lesson.
function preview(source, target) {
  const allowed = new Set('h1 h2 h3 h4 h5 h6 p br b em i strong table tr th td ul ol li details summary blockquote div section'.split(' '));
  function display(node) {
    if (node.nodeType === Node.TEXT_NODE) return esc(node.data);
    const tag = node.localName;
    if (['script', 'style', 'svg', 'noscript'].includes(tag)) return '';
    const inner = Array.from(node.childNodes, display).join('');
    return allowed.has(tag) ? `<${tag}>${inner}</${tag}>` : inner;
  }
  target.innerHTML = `<p class="hint">Предпросмотр текста без оформления сайта и интерактивных элементов.</p>
    <iframe title="Предпросмотр текста" sandbox=""></iframe>`;
  target.querySelector('iframe').srcdoc = `<!doctype html><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <style>body{margin:24px;color:#1d2634;font:16px/1.6 system-ui;overflow-wrap:anywhere}td,th{padding:5px;border:1px solid #eee}</style>
    ${display(parseLesson(source.value).content)}`;
}

function article(page) {
  const slug = encodeURIComponent(page.slug);
  const path = page.slug === 'index' ? '/' : '/pages/' + slug + '.html';
  actions.innerHTML = `<a href="#pages" class="btn">${icon('arrow-left')}Материалы</a>${save}`;
  view.innerHTML = `<form id="editor" class="panel stack padded">
    <div class="bar details"><span class="muted">${esc(page.group)}</span>
      <a class="text-link" target="_blank" rel="noopener" href="${path}">На сайте ${icon('external-link')}</a></div>
    <label>${page.slug === 'index' ? 'Название сайта' : 'Название в меню'}<input name="title" value="${esc(page.title)}" maxlength="${page.slug === 'index' ? 100 : 200}" required></label>
    ${page.slug === 'certificate' ? '<p class="hint">Тексты сертификата меняются в <a class="text-link" href="#catalog/certificate">данных сайта</a>.</p>' : ''}
    ${page.slug === 'index' ? '<p class="hint">Бренд и описание главной страницы меняются в <a class="text-link" href="#settings">настройках сайта</a>.</p>' : ''}
    <div class="tabs">
      <button type="button" data-mode="text">${icon('type')}Текст</button>
      <button type="button" data-mode="html">${icon('code')}HTML</button>
      <button type="button" data-mode="preview">${icon('eye')}Просмотр</button>
    </div>
    <p class="error" role="alert"></p>
    <div id="fragments" class="stack"></div>
    <label id="source" hidden>HTML страницы
      <small>Здесь можно изменить структуру, ссылки и атрибуты вопросов, включая правильные ответы (data-answer).</small>
      <textarea name="html" class="code" spellcheck="false" maxlength="500000"></textarea>
    </label>
    <button class="btn primary" type="submit">${icon('save')}Сохранить изменения</button>
  </form>`;
  const source = $('#source textarea');
  source.value = page.html;
  const target = $('#fragments');
  function select(mode) {
    for (const btn of document.querySelectorAll('[data-mode]')) btn.setAttribute('aria-pressed', btn.dataset.mode === mode);
    $('#source').hidden = mode !== 'html';
    target.hidden = mode === 'html';
    if (mode === 'text') editText(source, target);
    if (mode === 'preview') preview(source, target);
  }
  for (const btn of document.querySelectorAll('[data-mode]')) btn.onclick = () => select(btn.dataset.mode);
  select('text');
  bindEditor('pages/' + slug, page.version, form => ({title: form.elements.title.value.trim(), html: source.value}));
}

function settings(s) {
  actions.innerHTML = `<a class="btn" href="#catalog">${icon('braces')}Данные сайта</a>${save}`;
  view.innerHTML = `<form id="editor" class="stack">
    <p class="error" role="alert"></p>
    <div class="panel padded stack">
      <h2>О сайте</h2>
      <div class="columns">
        <label>Название сайта<input name="name" maxlength="100" required></label>
        <label>Бренд в шапке<input name="brand" maxlength="100" required></label>
      </div>
      <label>Описание на главной<textarea name="description" rows="3" maxlength="500" required></textarea></label>
    </div>
    <div class="panel padded stack">
      <h2>Страница входа</h2>
      <div class="columns">
        <label>Заголовок<input name="login_heading" maxlength="100" required></label>
        <label>Кнопка входа<input name="login_button" maxlength="100" required></label>
      </div>
      <label>Подсказка сотруднику<textarea name="login_hint" rows="2" maxlength="200" required></textarea></label>
    </div>
    <div class="panel padded stack">
      <h2>Подписи и нижняя часть сайта</h2>
      <div class="columns">
        <label>Пункт меню модулей<input name="nav_modules" maxlength="100" required></label>
        <label>Пункт меню справочника<input name="nav_reference" maxlength="100" required></label>
        <label>Пункт меню инструментов<input name="nav_tools" maxlength="100" required></label>
        <label>Над названием сайта<input name="site_badge" maxlength="100" required></label>
        <label>Поиск на главной<input name="search_label" maxlength="100" required></label>
        <label>Заголовок прогресса<input name="progress_label" maxlength="100" required></label>
        <label>Кнопка первого урока<input name="start_label" maxlength="100" required></label>
        <label>Кнопка продолжения<input name="continue_label" maxlength="100" required></label>
        <label>Подпись рядом с брендом<input name="footer_note" maxlength="200"></label>
      </div>
      <label>Описание внизу страницы<textarea name="footer_text" rows="2" maxlength="500"></textarea></label>
    </div>
    <div class="panel padded stack">
      <h2>Интерфейс</h2>
      <div class="columns">
        <label>Тема<select name="theme"><option value="auto">Системная</option><option value="dark">Тёмная</option><option value="light">Светлая</option></select></label>
        <label>Шрифт<select name="font"><option value="system">Системный</option><option value="sans">Без засечек</option><option value="serif">С засечками</option></select></label>
        <label>Акцент<span class="row"><input type="color" name="accent"><span class="hint" id="accent"></span></span></label>
        <label>Фон светлой темы<span class="row"><input type="color" name="light_background"><span class="hint" id="light_background"></span></span></label>
        <label>Фон тёмной темы<span class="row"><input type="color" name="background"><span class="hint" id="background"></span></span></label>
      </div>
      <label>Скругление углов<span class="row"><input type="range" min="0" max="40" name="radius"><span id="radius"></span></span></label>
      <small>Пример цветов тёмной темы и шрифта</small>
      <div class="sample"><strong></strong><p></p><span>Начать обучение</span></div>
    </div>
    <a class="panel padded material" href="#catalog">${icon('braces')}<b>Данные сайта</b><small>Курс, график, контакты, уведомления и сертификаты</small>${icon('chevron-right')}</a>
  </form>`;
  const form = $('#editor');
  for (const field of form.elements) field.value = s[field.name];
  function update() {
    const fields = Object.fromEntries(new FormData(form));
    const box = $('.sample');
    box.style.background = fields.background;
    box.style.fontFamily = {system:'system-ui', sans:'Arial, sans-serif', serif:'Georgia, serif'}[fields.font];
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
    salary:'Расчёт зарплаты', certificate:'Сертификат', announcements:'Объявления'
  };
  const hints = {
    shift:'Время в формате ЧЧ:ММ. arrival — приход, opening — открытие, returns — сбор возвратов.',
    passPercent:'Укажите целое число от 1 до 100 без кавычек и знака процента.',
    contacts:'Пример списка контактов — [{"title":"Руководитель","text":"Старший смены","url":"tel:+70000000000"}]. Поле url можно опустить.',
    announcements:'Пример — [{"id":"notice-1","title":"Смена","text":"Проверьте новый график"}]. Для повторного показа измените id.',
    messages:'Оставьте подстановки {lesson} и {next} там, где должны появиться названия уроков.',
    certificate:'Сайт подставит имя и баллы сотрудника вместо {name} и {score}.',
    salary:'rate — ставка за полную смену, shiftHours — длительность смены в часах, tax — налог в процентах.'
  };
  actions.innerHTML = `<a href="#settings" class="btn">${icon('arrow-left')}Настройки сайта</a>${save}`;
  view.innerHTML = `<form id="editor" class="panel padded stack"><h2>Данные сайта</h2>
    <p class="hint">Редактируйте значения в формате JSON. Сохраняйте названия ключей и идентификаторы страниц slug. Текст самих уроков можно менять в разделе «Материалы».</p>
    <p class="error" role="alert"></p>
    <label>Раздел<select id="field">${Object.keys(data).map(key =>
      `<option value="${esc(key)}">${esc(sections[key] || key)}</option>`).join('')}</select></label>
    <p id="field-hint" class="hint"></p><label id="json"></label></form>`;
  const entries = new Map(Object.entries(data).map(([k, v]) => [k, JSON.stringify(v, null, 2)]));
  const select = $('#field');
  if (entries.has(initial)) select.value = initial;
  function show() {
    const key = select.value;
    $('#field-hint').textContent = hints[key] || '';
    $('#field-hint').hidden = !hints[key];
    $('#json').innerHTML = `${esc(key)}<textarea class="code" spellcheck="false"></textarea>`;
    const area = $('#json textarea');
    area.value = entries.get(key);
    area.oninput = () => entries.set(key, area.value);
  }
  show();
  select.oninput = e => e.stopPropagation();
  select.onchange = show;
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

async function render() {
  if (modified && !confirm('Покинуть страницу без сохранения изменений?')) {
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
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === '#' + activeSection) {
      link.setAttribute('aria-current', 'page');
      link.scrollIntoView({block:'nearest', inline:'nearest'});
    } else link.removeAttribute('aria-current');
  }
  dialog.close();
  window.scrollTo(0,0);
  document.title = heading + ' · Панель управления';
  $('h1').textContent = heading;
  $('#eyebrow').textContent = new Date().toLocaleDateString('ru-RU', {
    weekday:'long', day:'numeric', month:'long', year:'numeric'
  });
  actions.innerHTML = '';
  view.innerHTML = '<div class="empty">Загрузка…</div>';
  try {
    const filter = /^\d+$/.test(param) ? param : '';
    const offset = Number(new URLSearchParams(query).get('offset')) || 0;
    const start = Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
    const resource = key === 'overview' ? 'stats' : key === 'pages' && param
      ? 'pages/' + encodeURIComponent(param) : key;
    const data = key === 'sessions' ? await Promise.all([
      request(ADMIN + 'users'),
      request(ADMIN + `sessions?limit=50&offset=${start}` + (filter ? '&user_id=' + filter : ''))
    ]) : await request(ADMIN + resource);
    if (page !== pageNumber) return;
    if (key === 'overview' || key === 'users') {
      actions.innerHTML = refresh + create;
      $('#create').onclick = () => userForm();
    } else if (key === 'sessions') actions.innerHTML = refresh;
    if ($('#refresh')) $('#refresh').onclick = render;
    if (key === 'overview') overview(data);
    if (key === 'users') users(data);
    if (key === 'sessions') sessions(...data, filter, start);
    if (key === 'pages') param ? article(data) : pages(data);
    if (key === 'settings') settings(data);
    if (key === 'catalog') catalog(data, param);
    icons();
  } catch (error) {
    if (page !== pageNumber) return;
    actions.innerHTML = refresh;
    $('#refresh').onclick = render;
    view.innerHTML = empty(esc(error.message));
    icons();
  }
}

$('#logout').onclick = async () => {
  if (modified && !confirm('Выйти без сохранения изменений?')) return;
  try {
    await request('/api/logout', 'POST');
    modified = false;
    if (window.BroadcastChannel) new BroadcastChannel('imperial-auth').postMessage('logout');
    location.replace('/login');
  } catch (error) {
    modal('Не удалось выйти', esc(error.message));
  }
};
window.addEventListener('beforeunload', e => {
  if (!modified) return;
  e.preventDefault();
  e.returnValue = true;
});
window.addEventListener('hashchange', render);
dialog.addEventListener('close', () => { if (!dialog.open) dialog.replaceChildren(); });
$('#brand').textContent = document.documentElement.dataset.siteName || 'IMPERIAL';
request('/api/me').then(user => { $('#login').textContent = user.login; }).catch(error => notice(error.message));
render();
