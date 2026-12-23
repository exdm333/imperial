// Render the same learner menu in the course and in isolated editor previews.
(() => {
  const profile = window.accountProfile;
  const {user, site} = profile;
  document.documentElement.classList.add('js');

  const reads = !profile.preview && window.BroadcastChannel &&
    new BroadcastChannel('imperial-news-' + user.id);
  let revision = 0;
  ImperialUI.setNewsCount = count => {
    profile.unread_news = count;
    if (!count) ImperialUI.clearNewsDots?.();
    for (const badge of document.querySelectorAll('[data-news-count]')) {
      badge.hidden = !count;
      const link = badge.closest('a');
      badge.textContent = link && count > 99 ? '99+' : String(count || '');
      if (link) {
        link.setAttribute('aria-label', count ? 'Новости, непрочитанных ' + count : 'Новости');
        if (link.classList.contains('news-bell')) link.hidden = !count;
      }
    }
  };
  // A read in a second tab may have committed while this response was in flight.
  ImperialUI.beginNewsUpdate = () => {
    const request = revision;
    return (count, items) => {
      if (items) {
        ImperialUI.clearNewsDots(items);
        if (reads) reads.postMessage(items);
      }
      if (request !== revision) return ImperialUI.refreshNews();
      revision++;
      ImperialUI.setNewsCount(count);
    };
  };
  ImperialUI.refreshNews = async () => {
    const request = ++revision;
    try {
      const response = await fetch('/api/news/unread', {cache:'no-store'});
      if (!response.ok) return;
      const data = await response.json();
      if (data.account === user.id && request === revision) ImperialUI.setNewsCount(data.unread_news);
    } catch { /* The next session check will refresh the counter. */ }
  };
  if (reads) reads.onmessage = ({data}) => {
    if (Array.isArray(data)) ImperialUI.clearNewsDots?.(data);
    ImperialUI.refreshNews();
  };

  document.addEventListener('DOMContentLoaded', () => {
    const actions = document.querySelector('.topbar-actions');
    const menu = document.createElement('details');
    menu.className = 'account';
    menu.innerHTML = `<summary aria-label="Профиль" title="Профиль">${ImperialUI.avatar(user)}</summary>
      <div class="account-panel">
        <div class="account-info">${ImperialUI.avatar(user, 'lg')}<div><strong data-account-name></strong><span data-account-role data-slot="badge" data-variant="secondary"></span></div></div>
        <a href="/news"><i data-lucide="bell"></i>Новости<span data-news-count hidden></span></a>
        <a href="/profile"><i data-lucide="circle-user-round"></i>Личный кабинет</a>
        ${user.is_admin ? '<a href="/admin"><i data-lucide="sliders-horizontal"></i>Управление</a>' : ''}
        <button type="button" data-slot="button" data-variant="ghost"><i data-lucide="log-out"></i>Выйти</button>
      </div>`;
    ImperialUI.showIdentity(menu);
    if (!['index', 'news'].includes(profile.page)) {
      const bell = ImperialUI.slot('a', 'button');
      Object.assign(bell.dataset, {variant:'ghost', size:'icon'});
      bell.className = 'news-bell';
      bell.href = '/news';
      bell.innerHTML = '<i data-lucide="bell"></i><span data-news-count hidden></span>';
      actions.append(bell);
    }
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
      const news = document.createElement('a');
      news.href = '/news';
      news.innerHTML = '<i data-lucide="bell"></i><span>Новости</span><span data-news-count hidden></span>';
      nav.append(news);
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
    ImperialUI.setNewsCount(profile.unread_news || 0);
    lucide.createIcons();
    document.addEventListener('click', e => { if (!menu.contains(e.target)) menu.open = false; });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
    if (accountStorage.logout) menu.querySelector('button').onclick = accountStorage.logout;
  });
})();
