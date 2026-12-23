// Runs before the lesson scripts so the previous user's data never enters the page.
(() => {
  const root = document.documentElement;
  const profile = window.accountProfile;
  const account = profile.user.id;
  const auth = window.BroadcastChannel && new BroadcastChannel('imperial-auth');
  const headers = {'Content-Type':'application/json', 'X-Requested-With':'fetch'};
  let leaving = false;

  function leave() {
    leaving = true;
    ImperialUI.clearHistory();
    root.style.visibility = 'hidden';
    location.replace('/login');
  }
  if (auth) auth.onmessage = leave;

  async function check() {
    try {
      const response = await fetch('/api/me');
      if (response.status === 401) return leave();
      if (!response.ok) return;
      const current = await response.json();
      if (current.id !== account) return leave();
      ImperialUI.updateAvatar(current.avatar_url);
      root.style.visibility = '';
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
      const error = ImperialUI.alert(document.createElement('div'), {
        title:'Не удалось сохранить изменения', text:'Проверьте соединение и повторите попытку.', type:'danger',
      });
      error.id = 'sync-error';
      const retry = ImperialUI.slot('button', 'button', 'Повторить');
      retry.type = 'button';
      retry.dataset.variant = 'outline';
      retry.onclick = flush;
      error.append(retry);
      document.body.append(error);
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
    setAvatar(url) {
      ImperialUI.updateAvatar(url);
      changes?.postMessage({avatar_url:url});
    },
  };
  if (changes) changes.onmessage = event => {
    for (const [key, value] of Object.entries(event.data)) {
      if (key === 'avatar_url') {
        ImperialUI.updateAvatar(value);
        continue;
      }
      if (Object.hasOwn(pending, key)) continue;
      state[key] = value;
      window.dispatchEvent(Object.assign(new Event('account-change'), {key}));
    }
  };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

  if (profile.page === 'admin') return;
  root.classList.add('js');

  document.addEventListener('DOMContentLoaded', () => {
    const actions = document.querySelector('.topbar-actions');
    const menu = document.createElement('details');
    menu.className = 'account';
    menu.innerHTML = `<summary aria-label="Профиль" title="Профиль">${ImperialUI.avatar(user)}</summary>
      <div class="account-panel">
        <div class="account-info">${ImperialUI.avatar(user, 'lg')}<div><strong></strong><span data-slot="badge" data-variant="secondary">${user.is_admin ? 'Администратор' : 'Сотрудник'}</span></div></div>
        <a href="/profile"><i data-lucide="circle-user-round"></i>Личный кабинет</a>
        ${user.is_admin ? '<a href="/admin"><i data-lucide="sliders-horizontal"></i>Управление</a>' : ''}
        <button type="button" data-slot="button" data-variant="ghost"><i data-lucide="log-out"></i>Выйти</button>
      </div>`;
    menu.querySelector('strong').textContent = user.login;
    if (profile.page !== 'profile') {
      const cabinet = ImperialUI.slot('a', 'button', 'Личный кабинет');
      cabinet.dataset.variant = 'ghost';
      cabinet.className = 'cabinet-link';
      cabinet.href = '/profile';
      actions.append(cabinet);
    }
    actions.append(menu);
    const logo = document.querySelector('.topbar .logo');
    if (profile.page === 'index') {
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
      function currentLink() {
        for (const link of nav.children) {
          if (link.hash === (location.hash.startsWith('#module-') ? '#modules' : location.hash || '#modules')) link.setAttribute('aria-current','location');
          else link.removeAttribute('aria-current');
        }
      }
      currentLink();
      window.addEventListener('hashchange', currentLink);
    }
    lucide.createIcons();
    document.addEventListener('click', e => { if (!menu.contains(e.target)) menu.open = false; });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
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
        ImperialUI.notify({type:'danger',title:'Не удалось выйти',text:'Проверьте соединение и повторите попытку.'});
        button.disabled = false;
      }
    };
  });
})();
