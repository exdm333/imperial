// Set the theme before paint. Only the signed-in user's choice is stored on the server.
(() => {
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

  function apply() {
    const fallback = site.theme === 'auto' ? (system.matches ? 'light' : 'dark') : site.theme;
    const light = (choice || fallback) === 'light';
    root.dataset.theme = light ? 'light' : 'dark';
    if (colorMeta) colorMeta.content = light ? site.light_background : site.background;
    document.querySelectorAll('[data-theme-toggle]').forEach(button => {
      button.title = light ? 'Включить тёмную тему' : 'Включить светлую тему';
      button.setAttribute('aria-label', button.title);
    });
  }
  configure();
  if (profile?.page === 'admin') window.addEventListener('site-settings', event => {
    Object.assign(site, event.detail);
    configure();
  });
  document.addEventListener('DOMContentLoaded', apply);
  document.addEventListener('click', event => {
    if (!event.target.closest('[data-theme-toggle]')) return;
    choice = root.dataset.theme === 'dark' ? 'light' : 'dark';
    apply();
    if (profile) {
      accountStorage.setItem(key, choice);
      accountStorage.flush();
    } else {
      try { localStorage.setItem(guestKey, choice); } catch {}
    }
  });
  system.addEventListener('change', apply);
  window.addEventListener('account-change', event => {
    if (event.key === key) {
      choice = accountStorage.getItem(key);
      apply();
    }
  });
})();
