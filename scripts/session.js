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
      ImperialUI.updateAvatar(current.avatar_url, current.name);
      ImperialUI.refreshNews?.();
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

  const {site, lessonToken} = profile;
  const state = {...profile.state};
  const studyKeys = ['imperial-progress', 'imperial-activity'];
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
    if (studyKeys.includes(key) || state[key] === value) return;
    state[key] = pending[key] = value;
    clearTimeout(delay);
    delay = setTimeout(flush, 150);
  }
  // Course state is read-only. Notify other tabs to fetch it from the server.
  let completion;
  let turn = 0;
  let refreshId = 0;
  function applyStudy(data) {
    for (const key of studyKeys) {
      if (!data[key]) continue;
      const value = JSON.stringify(data[key]);
      if (state[key] === value) continue;
      state[key] = value;
      window.dispatchEvent(Object.assign(new Event('account-change'), {key}));
    }
  }
  async function refreshStudy() {
    const id = ++refreshId;
    try {
      const response = await fetch('/api/progress');
      if (!response.ok) return;
      const data = await response.json();
      if (id === refreshId && data.account === account) applyStudy(data);
    } catch { /* The next page load reads the saved results. */ }
  }
  async function submit(answers) {
    const payload = {account, token:lessonToken};
    if (answers) Object.assign(payload, {answers, turn});
    try {
      const response = await fetch('/api/progress', {
        method:'POST', headers, keepalive:true, body:JSON.stringify(payload),
      });
      if ([401,409].includes(response.status)) leave();
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.detail || 'Повторите попытку через минуту.');
      }
      const data = await response.json();
      if (answers) {
        turn++;
        profile.games = data.games;
      }
      refreshId++;
      applyStudy(data);
      changes?.postMessage({study:true});
      return data['imperial-progress'].quiz[profile.page];
    } catch (error) {
      if (!leaving) ImperialUI.notify({
        id:'progress-error', type:'danger', title:'Не удалось сохранить результат',
        text:error instanceof TypeError ? 'Проверьте соединение и повторите попытку.' : error.message,
      });
      throw error;
    }
  }

  // Send a heartbeat while a lesson is actively viewed. The server measures elapsed time.
  if (lessonToken) {
    let lastActive = Date.now();
    const wake = () => { lastActive = Date.now(); };
    for (const type of ['scroll','pointerdown','pointermove','keydown','wheel','touchstart']) {
      window.addEventListener(type, wake, {passive:true});
    }
    async function heartbeat() {
      if (leaving || Date.now() - lastActive > 120000) return;
      try {
        const response = await fetch('/api/progress/time', {
          method:'POST', headers, keepalive:true,
          body:JSON.stringify({account, token:lessonToken, offset:new Date().getTimezoneOffset()}),
        });
        if (!response.ok) return;
        applyStudy(await response.json());
        changes?.postMessage({study:true});
      } catch { /* Retry at the next heartbeat. */ }
    }
    heartbeat();
    setInterval(() => { if (!document.hidden) heartbeat(); }, 30000);
    document.addEventListener('visibilitychange', () => { if (document.hidden) heartbeat(); });
  }

  // The target page reads progress on the server. Wait for writes before following
  // a link so an immediately opened lesson already sees the completed step.
  async function navigate(href) {
    if (completion) {
      try { await completion; } catch { return; }
    }
    await flush();
    if (!leaving && !Object.keys(pending).length) location.assign(href);
  }
  window.addEventListener('click', event => {
    if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.altKey || (!completion && !saving && !Object.keys(pending).length)) return;
    const link = event.target.closest('a[href]');
    if (!link || link.target || link.hasAttribute('download') || link.origin !== location.origin ||
        link.getAttribute('href').startsWith('#') || link.pathname === location.pathname) return;
    event.preventDefault();
    navigate(link.href);
  });
  window.accountStorage = {
    navigate,
    get completing() { return completion; },
    complete(answers) {
      if (!completion) completion = submit(answers).finally(() => { completion = null; });
      return completion;
    },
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
    if (event.data.study) return refreshStudy();
    for (const [key, value] of Object.entries(event.data)) {
      if (studyKeys.includes(key)) continue;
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

  window.accountStorage.logout = async event => {
    const button = event.currentTarget;
    button.disabled = true;
    if (completion) await completion.catch(() => {});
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
})();
