// Render the same learner menu in the course and in isolated editor previews.
(() => {
  const profile = window.accountProfile;
  const {user, site} = profile;
  document.documentElement.classList.add('js');

  document.addEventListener('DOMContentLoaded', () => {
    const actions = document.querySelector('.topbar-actions');
    const menu = document.createElement('details');
    menu.className = 'account';
    menu.innerHTML = `<summary aria-label="Профиль" title="Профиль">${ImperialUI.avatar(user)}</summary>
      <div class="account-panel">
        <div class="account-info">${ImperialUI.avatar(user, 'lg')}<div><strong data-account-name></strong><span data-account-role data-slot="badge" data-variant="secondary"></span></div></div>
        <a href="/news"><i data-lucide="bell"></i>Новости</a>
        <a href="/profile"><i data-lucide="circle-user-round"></i>Личный кабинет</a>
        ${user.is_admin ? '<a href="/admin"><i data-lucide="sliders-horizontal"></i>Управление</a>' : ''}
        <button type="button" data-slot="button" data-variant="ghost"><i data-lucide="log-out"></i>Выйти</button>
      </div>`;
    ImperialUI.showIdentity(menu);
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
      news.textContent = 'Новости';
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
    lucide.createIcons();
    document.addEventListener('click', e => { if (!menu.contains(e.target)) menu.open = false; });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
    if (accountStorage.logout) menu.querySelector('button').onclick = accountStorage.logout;
  });
})();
