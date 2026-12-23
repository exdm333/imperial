// Set the theme before paint. Only the signed-in user's choice is stored on the server.
(() => {
  window.ImperialUI = {};
  const root = document.documentElement;
  const data = document.querySelector('#account-data');
  const profile = data && JSON.parse(data.textContent);
  if (profile) window.accountProfile = profile;
  const site = profile?.site || {...root.dataset};
  const system = matchMedia('(prefers-color-scheme: light)');
  const key = 'imperial-theme';
  const guestKey = 'imperial-login-theme';
  const style = root.style;
  const colorMeta = document.querySelector('meta[name=theme-color]');
  const fonts = {sans: 'Arial, sans-serif', serif: 'Georgia, serif'};
  let choice = profile?.state[key];
  if (!profile) {
    try { choice = localStorage.getItem(guestKey); } catch {}
  }
  function configure() {
    if (site.accent) {
      const [r, g, b] = site.accent.slice(1).match(/../g).map(s => parseInt(s,16));
      style.setProperty('--primary', site.accent);
      style.setProperty('--primary-foreground', 299*r + 587*g + 114*b > 145000 ? '#171208' : '#fff');
    }
    if (site.background) style.setProperty('--dark-bg', site.background);
    if (site.light_background) style.setProperty('--light-bg', site.light_background);
    if (site.radius != null) style.setProperty('--radius', site.radius + 'px');
    if (fonts[site.font]) style.setProperty('--font', fonts[site.font]);
    else style.removeProperty('--font');
    apply();
  }

  function selectedTheme() {
    return choice || (site.theme === 'auto' ? (system.matches ? 'light' : 'dark') : site.theme);
  }
  function apply() {
    root.dataset.theme = selectedTheme();
    const light = root.dataset.theme === 'light';
    if (colorMeta) colorMeta.content = light ? site.light_background : site.background;
    document.querySelectorAll('[data-theme-toggle]').forEach(button => {
      button.title = light ? 'Включить тёмную тему' : 'Включить светлую тему';
      button.setAttribute('aria-label', button.title);
    });
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let transition;
  function changeTheme(button = document.querySelector('[data-theme-toggle]')) {
    if (document.hidden || reduced.matches || !document.startViewTransition || !button) {
      transition?.skipTransition();
      apply();
      return;
    }
    if (transition) {
      // A second click may arrive while the browser is still capturing the snapshots.
      transition.ready.then(() => {
        const wave = document.getAnimations().find(a => a.animationName === 'theme-reveal');
        const forward = root.dataset.theme === selectedTheme();
        // Reversing at time zero would start at the far end of the animation.
        if (!forward && !wave?.currentTime) transition.skipTransition();
        else if (wave && (wave.playbackRate > 0) !== forward) wave.reverse();
      }, () => {}); // A skipped transition has no snapshots to reverse.
      return;
    }
    if (root.dataset.theme === selectedTheme()) return;

    const rect = button.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    style.setProperty('--theme-x', x + 'px');
    style.setProperty('--theme-y', y + 'px');
    // The mask becomes fully opaque at 90% of its radius.
    style.setProperty('--theme-radius', Math.ceil(radius / .9) + 'px');
    root.classList.add('theme-switching');
    transition = document.startViewTransition(() => {
      if (root.dataset.theme === selectedTheme()) transition.skipTransition();
      else apply();
    });
    transition.finished.then(() => {
      transition = null;
      root.classList.remove('theme-switching');
      for (const prop of ['--theme-x', '--theme-y', '--theme-radius']) style.removeProperty(prop);
      if (root.dataset.theme !== selectedTheme()) apply();
    });
  }
  reduced.addEventListener('change', () => { if (reduced.matches) transition?.skipTransition(); });
  configure();
  if (profile?.page === 'admin') window.addEventListener('site-settings', event => {
    Object.assign(site, event.detail);
    configure();
  });
  document.addEventListener('DOMContentLoaded', apply);
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-theme-toggle]');
    if (!button) return;
    choice = selectedTheme() === 'dark' ? 'light' : 'dark';
    changeTheme(button);
    if (profile) {
      accountStorage.setItem(key, choice);
      accountStorage.flush();
    } else {
      try { localStorage.setItem(guestKey, choice); } catch {}
    }
  });
  system.addEventListener('change', () => {
    if (!choice && site.theme === 'auto') changeTheme();
  });
  window.addEventListener('account-change', event => {
    if (event.key === key) {
      choice = accountStorage.getItem(key);
      changeTheme();
    }
  });
})();

// The employee's sign-in ID never supplies their public name or initials.
(() => {
  const ui = window.ImperialUI;
  const profile = window.accountProfile;
  const historyKey = 'imperial-pages';
  const role = user => user.is_admin ? 'Администратор' : 'Сотрудник';
  ui.showIdentity = container => {
    const {user} = profile;
    container.querySelector('[data-account-name]').textContent = user.name || role(user);
    const badge = container.querySelector('[data-account-role]');
    badge.textContent = role(user);
    badge.hidden = !user.name;
  };
  ui.avatar = (user, size = 'default') => {
    const {name, avatar_url} = user;
    const label = name || (user.user_id === null ? 'Гость' : role(user));
    const words = label.match(/[\p{L}\p{N}]+/gu) || [];
    const letters = words.length > 1 ? [...words[0]][0] + [...words.at(-1)][0] :
      [...(words[0] || '?')][0];
    const avatar = document.createElement('span');
    avatar.dataset.slot = 'avatar';
    avatar.dataset.size = size;
    avatar.dataset.user = user.user_id ?? user.id;
    avatar.setAttribute('aria-hidden', 'true');
    const fallback = document.createElement('span');
    fallback.dataset.slot = 'avatar-fallback';
    fallback.textContent = letters.toLocaleUpperCase('ru') || '?';
    avatar.append(fallback);
    if (avatar_url) {
      const image = slot('img', 'avatar-image');
      image.alt = '';
      image.loading = 'lazy';
      image.src = avatar_url;
      avatar.append(image);
    }
    return avatar.outerHTML;
  };

  ui.slot = slot;
  ui.clearHistory = () => {
    try { sessionStorage.removeItem(historyKey); } catch {}
  };
  if (!profile) {
    ui.clearHistory();
    return;
  }
  document.addEventListener('error', event => {
    if (event.target.matches?.('[data-slot=avatar-image]')) event.target.remove();
  }, true);

  ui.updateAvatar = (url, name = profile.user.name) => {
    if (profile.user.avatar_url === url && profile.user.name === name) return;
    if (profile.user.name !== name) {
      profile.user.name = name;
      document.querySelectorAll('.profile-identity, .account-info').forEach(ui.showIdentity);
    }
    profile.user.avatar_url = url;
    for (const avatar of document.querySelectorAll('[data-slot=avatar]')) {
      if (avatar.dataset.user === String(profile.user.id)) {
        avatar.outerHTML = ui.avatar(profile.user, avatar.dataset.size);
      }
    }
    document.dispatchEvent(new Event('imperial:avatar'));
  };

  // One entry per visited page, in this tab only. Never reuse another account's trail.
  let visits = [];
  function loadVisits() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(historyKey));
      if (saved?.user !== profile.user.id) return [];
      return saved.pages.filter(item => typeof item.label === 'string' &&
        /^\/(?:profile|news|admin(?:#.*)?|pages\/[\w-]+\.html)?$/.test(item.href) &&
        (profile.user.is_admin || !item.href.startsWith('/admin')));
    } catch { return visits; }
  }

  function remember(label) {
    if (profile.preview) return;
    const href = profile.page === 'index' ? '/' :
      profile.page === 'admin' ? '/admin' + (location.hash || '#users') : location.pathname;
    visits = loadVisits().filter(item => item.href !== href);
    visits.unshift({href, label:profile.page === 'admin' ? 'Панель · ' + label : label});
    try {
      sessionStorage.setItem(historyKey, JSON.stringify({user:profile.user.id, pages:visits}));
    } catch {}
  }

  // Back/forward cache can restore the page after more visits in this tab.
  window.addEventListener('pageshow', event => {
    if (event.persisted) remember(document.querySelector('[data-slot=breadcrumb-page]')?.textContent || 'Главная');
  });

  function slot(tag, name, text) {
    const node = document.createElement(tag);
    node.dataset.slot = name;
    if (text) node.textContent = text;
    return node;
  }

  // A native popover keeps the history usable inside narrow and scrolling headers.
  function historyMenu(parents) {
    const box = slot('div', 'page-history');
    const button = slot('button', 'button');
    button.type = 'button';
    button.dataset.size = 'icon-sm';
    button.dataset.variant = 'ghost';
    button.title = 'История переходов';
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-expanded', 'false');
    button.append(lucide.icon('history'));
    const pop = slot('div', 'history-content');
    pop.popover = 'auto';
    pop.id = 'page-history';
    button.setAttribute('popovertarget', pop.id);
    button.setAttribute('aria-controls', pop.id);
    box.append(button, pop);

    function section(title, entries) {
      if (!entries.length) return;
      pop.append(slot('div', 'history-label', title));
      for (const {label, href} of entries) {
        const link = slot('a', 'history-link', label);
        link.href = href;
        link.onclick = () => pop.hidePopover();
        pop.append(link);
      }
    }
    function position() {
      const rect = button.getBoundingClientRect();
      pop.style.setProperty('--menu-x', rect.left + 'px');
      pop.style.top = (rect.bottom + 5) + 'px';
    }
    pop.addEventListener('beforetoggle', event => {
      const open = event.newState === 'open';
      button.setAttribute('aria-expanded', open);
      if (!open) return;
      position();
      pop.replaceChildren();
      section('Разделы', parents);
      section('Недавние страницы', visits.slice(1).filter(item =>
        (profile.page !== 'admin' || item.href !== '/profile') &&
        !parents.some(parent => new URL(parent.href, location.href).href === location.origin + item.href)));
      if (!pop.childElementCount) pop.append(slot('p', 'history-empty', 'Вы пока не открывали другие страницы.'));
    });
    pop.addEventListener('toggle', event => {
      if (event.newState === 'open') {
        pop.scrollTop = 0;
        window.addEventListener('resize', position);
        pop.querySelector('a')?.focus({preventScroll:true});
      } else window.removeEventListener('resize', position);
    });
    pop.addEventListener('keydown', event => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      const links = [...pop.querySelectorAll('a')];
      const index = links.indexOf(document.activeElement);
      const next = {Home:0, End:links.length - 1, ArrowDown:index + 1, ArrowUp:index - 1};
      event.preventDefault();
      links[(next[event.key] + links.length) % links.length]?.focus();
    });
    return box;
  }

  ui.breadcrumb = (container, items) => {
    remember(items.at(-1).label);
    const nav = slot('nav', 'breadcrumb');
    nav.setAttribute('aria-label', 'Навигационная цепочка');
    const list = slot('ol', 'breadcrumb-list');
    for (const [index, item] of items.entries()) {
      if (index) {
        const arrow = slot('li', 'breadcrumb-separator');
        arrow.setAttribute('aria-hidden', 'true');
        arrow.append(lucide.icon('chevron-right'));
        list.append(arrow);
      }
      const li = slot('li', 'breadcrumb-item');
      const current = index === items.length - 1;
      const link = slot(current ? 'span' : 'a', current ? 'breadcrumb-page' : 'breadcrumb-link', item.label);
      if (current) link.setAttribute('aria-current', 'page');
      else link.href = item.href;
      link.title = item.label;
      li.append(link);
      list.append(li);
    }
    nav.append(list, historyMenu(items.slice(0, -1)));
    container.replaceChildren(nav);
  };
  ui.homeHistory = () => {
    remember('Главная');
    return historyMenu([]);
  };
})();
