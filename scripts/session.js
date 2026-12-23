// Runs before the lesson scripts so the previous user's data never enters the page.
(() => {
  const root = document.documentElement;
  const data = document.querySelector('#account-data');
  const profile = data && JSON.parse(data.textContent);
  const account = profile ? profile.user.id : Number(root.dataset.account);
  const auth = window.BroadcastChannel && new BroadcastChannel('imperial-auth');
  const headers = {'Content-Type':'application/json', 'X-Requested-With':'fetch'};
  let leaving = false;

  function leave() {
    leaving = true;
    root.style.visibility = 'hidden';
    location.replace('/login');
  }
  if (auth) auth.onmessage = leave;

  async function check() {
    try {
      const response = await fetch('/api/me');
      if (response.status === 401 || (response.ok && (await response.json()).id !== account)) leave();
      else if (response.ok) root.style.visibility = '';
    } catch { /* Retry at the next check. */ }
  }

  window.addEventListener('pageshow', event => { if (event.persisted) check(); });
  window.addEventListener('pagehide', event => { if (event.persisted) root.style.visibility = 'hidden'; });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  setInterval(() => { if (!document.hidden) check(); }, 30000);

  // Only actual interactions count. Coalesce bursts, including a final trailing update.
  let dirty = false;
  let timer;
  let lastSent = 0;
  function report() {
    if (!dirty || leaving) return;
    dirty = false;
    lastSent = Date.now();
    fetch('/api/activity', {
      method:'POST', headers, keepalive:true, body:JSON.stringify({path:location.pathname})
    }).then(response => { if (response.status === 401) leave(); }).catch(() => {});
  }
  function interact() {
    if (dirty || document.hidden) return;
    dirty = true;
    timer = setTimeout(report, Math.max(0, lastSent + 5000 - Date.now()));
  }
  for (const type of ['pointerdown','keydown','scroll','input','hashchange']) {
    window.addEventListener(type, interact, {passive:true, capture:true});
  }
  window.addEventListener('pagehide', () => { clearTimeout(timer); report(); });
  if (!profile) return; // The admin shell only needs session checks and activity.

  const {user, state, site} = profile;
  window.accountSite = site;
  const changes = window.BroadcastChannel && new BroadcastChannel('imperial-state-' + account);
  let pending = {};
  let saving;
  let delay;
  async function flush() {
    clearTimeout(delay);
    if (saving) return saving.then(flush);
    if (leaving || !Object.keys(pending).length) return;
    const values = pending;
    pending = {};
    saving = fetch('/api/state', {
      method:'PUT', headers, keepalive:true, body:JSON.stringify({account, values}),
    }).then(response => {
      if (response.status === 401 || response.status === 409) return leave();
      if (!response.ok) throw new Error();
      if (changes) changes.postMessage(values);
      document.getElementById('sync-error')?.remove();
    }).catch(() => {
      pending = {...values, ...pending};
      if (!document.body || document.getElementById('sync-error')) return;
      const retry = document.createElement('button');
      retry.id = 'sync-error';
      retry.textContent = 'Не удалось сохранить изменения. Повторить';
      retry.onclick = flush;
      document.body.append(retry);
    }).finally(() => { saving = null; });
    return saving;
  }
  function change(key, value) {
    if (state[key] === value) return;
    state[key] = pending[key] = value;
    clearTimeout(delay);
    if (key === 'imperial-progress') flush();
    else delay = setTimeout(flush, 150);
  }
  // The target page reads progress on the server. Wait for writes before following
  // a link so an immediately opened lesson already sees the completed step.
  async function navigate(href) {
    await flush();
    if (!leaving && !Object.keys(pending).length) location.assign(href);
  }
  window.addEventListener('click', event => {
    if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.altKey || (!saving && !Object.keys(pending).length)) return;
    const link = event.target.closest('a[href]');
    if (!link || link.target || link.hasAttribute('download') || link.origin !== location.origin ||
        link.getAttribute('href').startsWith('#') || link.pathname === location.pathname) return;
    event.preventDefault();
    navigate(link.href);
  });
  window.accountStorage = {
    navigate,
    getItem: key => state[key] ?? null,
    setItem: change,
    removeItem: key => change(key, null),
    flush,
  };
  if (changes) changes.onmessage = event => {
    for (const [key, value] of Object.entries(event.data)) {
      if (Object.hasOwn(pending, key)) continue;
      state[key] = value;
      window.dispatchEvent(Object.assign(new Event('account-change'), {key}));
    }
  };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

  const system = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  root.dataset.theme = state['imperial-theme'] || (site.theme === 'auto' ? system : site.theme);
  root.classList.add('js');
  const fonts = {sans:'Arial, sans-serif', serif:'Georgia, serif'};
  if (fonts[site.font]) root.style.setProperty('--font', fonts[site.font]);
  root.style.setProperty('--site-color', site.accent);
  root.style.setProperty('--site-bg', site.background);
  root.style.setProperty('--light-bg', site.light_background);
  root.style.setProperty('--radius', site.radius + 'px');
  root.style.setProperty('--radius-sm', Math.round(site.radius * .7) + 'px');

  function ink(hex) {
    const [r,g,b] = hex.slice(1).match(/../g).map(x => parseInt(x, 16));
    return (r*299 + g*587 + b*114) > 145000 ? '#181f28' : '#fff';
  }
  root.style.setProperty('--on-gold', ink(site.accent));

  document.addEventListener('DOMContentLoaded', () => {
    const actions = document.querySelector('.topbar-actions');
    const menu = document.createElement('details');
    menu.className = 'account';
    menu.innerHTML = `<summary class="icon-btn" aria-label="Профиль" title="Профиль"><i data-lucide="user-round"></i></summary>
      <div class="account-panel">
        <strong></strong><small>${user.is_admin ? 'Администратор' : 'Сотрудник'}</small>
        ${user.is_admin ? '<a href="/admin"><i data-lucide="sliders-horizontal"></i>Управление</a>' : ''}
        <button type="button"><i data-lucide="log-out"></i>Выйти</button>
      </div>`;
    menu.querySelector('strong').textContent = user.login;
    actions.append(menu);
    const logo = document.querySelector('.topbar .logo');
    logo.insertAdjacentHTML('afterbegin','<i data-lucide="crown" aria-hidden="true"></i>');
    if (!document.body.classList.contains('doc-page')) {
      const nav = document.createElement('nav');
      nav.className = 'course-nav';
      nav.setAttribute('aria-label', 'Разделы сайта');
      for (const [id, label] of [['modules',site.nav_modules], ['quick',site.nav_reference], ['tools',site.nav_tools]]) {
        const link = document.createElement('a');
        link.href = '#' + id;
        link.textContent = label;
        nav.append(link);
      }
      logo.after(nav);
      document.querySelector('.paths')?.setAttribute('id','quick');
      document.querySelector('.tools-strip')?.setAttribute('id','tools');
    }
    lucide.createIcons();
    document.addEventListener('click', e => { if (!menu.contains(e.target)) menu.open = false; });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') menu.open = false; });
    menu.querySelector('button').onclick = async event => {
      const button = event.currentTarget;
      button.disabled = true;
      await flush();
      try {
        const response = await fetch('/api/logout', {method:'POST', headers});
        if (!response.ok) throw new Error();
        if (auth) auth.postMessage('logout');
        leave();
      } catch {
        button.textContent = 'Повторить выход';
        button.disabled = false;
      }
    };
  });
})();
