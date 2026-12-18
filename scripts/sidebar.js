// Боковое меню уроков. Строится из scripts/site-data.js, отмечает пройденные уроки.
// На телефоне/планшете выезжает по кнопке-бургеру (.burger).
(function () {
  const I = window.Imperial;
  const sidebar = document.getElementById('sidebar');
  if (!I || !sidebar) return;

  const root = document.documentElement;
  const toggle = document.querySelector('.burger');

  function link(page) {
    const classes = ['sidebar-link'];
    const isCurrent = page.slug === I.currentSlug;
    if (isCurrent) classes.push('is-current');
    if (!page.reference && !page.tool && I.progress.isDone(page.slug)) classes.push('is-done');
    const locked = !page.reference && !page.tool && I.progress.isLocked(page.slug);
    if (locked) classes.push('is-locked');

    const icon = page.reference || page.tool
      ? `<span class="status status--ref" aria-hidden="true">${I.icon(page.icon)}</span>`
      : locked
        ? `<span class="status status--lock" aria-hidden="true">${I.icon('lock')}</span>`
        : `<span class="status${page.type === 'quiz' ? ' status--quiz' : ''}" aria-hidden="true"></span>`;

    return `<li><a class="${classes.join(' ')}" href="${I.url(page.slug)}"${isCurrent ? ' aria-current="page"' : ''}>${icon}<span>${page.title}</span></a></li>`;
  }

  function externalLink(item) {
    return `
      <li>
        <a class="sidebar-link"
          href="${I.escapeHtml(item.url)}"
          target="_blank"
          rel="noopener noreferrer">
          <span class="status status--ref" aria-hidden="true">
            ${I.icon('arrow-up-right')}
          </span>
          <span>${I.escapeHtml(item.title)}</span>
        </a>
      </li>`;
  }

  // Сертификат: открыт после всех тестов, до этого — с замком
  function certificateLink(ready) {
    if (!I.certificateUrl) return '';
    const current = I.currentSlug === I.site.certificate.slug;
    return `<a class="sidebar-cert${ready ? ' is-ready' : ''}" href="${I.certificateUrl}"${current ? ' aria-current="page"' : ''}>
      ${I.icon(ready ? 'graduation' : 'lock')}<span>${ready ? 'Получить сертификат' : 'Сертификат — после всех тестов'}</span></a>`;
  }

  function render() {
    const scroll = sidebar.scrollTop;
    const overall = I.progress.overall();

    let html = `
      <a class="sidebar-home" href="${I.home}">${I.icon('arrow-left')}Главная</a>
      <div class="sidebar-progress">
        <div class="sidebar-progress-head"><span>Прогресс обучения</span><b>${overall.percent}%</b></div>
        <div class="progress"><div class="progress-fill" style="width:${overall.percent}%"></div></div>
        ${certificateLink(overall.percent === 100)}
      </div>`;

    I.site.modules.forEach((module, i) => {
      const stats = I.progress.moduleStats(module);
      const lessons = I.lessons.filter(l => l.module === module);
      html += `
        <div class="sidebar-group">
          <div class="sidebar-title"><span>${i + 1}. ${module.title}</span><span class="count">${stats.done}/${stats.total}</span></div>
          <ul class="sidebar-list">${lessons.map(link).join('')}</ul>
        </div>`;
    });

    html += `
      <div class="sidebar-group">
        <div class="sidebar-title"><span>${I.site.reference.title}</span></div>
        <ul class="sidebar-list">${I.reference.map(link).join('')}</ul>
      </div>`;

    html += `
      <div class="sidebar-group">
        <div class="sidebar-title">
          <span>${I.site.tools.title}</span>
        </div>
        <ul class="sidebar-list">
          ${I.tools.map(link).join('')}
        </ul>
      </div>`;

    (I.site.linkGroups || []).forEach(group => {
      html += `
        <div class="sidebar-group">
          <div class="sidebar-title">
            <span>${I.escapeHtml(group.title)}</span>
          </div>
          <ul class="sidebar-list">
            ${group.items.map(externalLink).join('')}
          </ul>
        </div>`;
    });

    sidebar.innerHTML = html;
    sidebar.scrollTop = scroll;
  }

  render();
  document.addEventListener('imperial:progress', render);

  // Текущий урок — по центру меню (без прокрутки самой страницы)
  const current = sidebar.querySelector('.is-current');
  if (current) sidebar.scrollTop = current.offsetTop - sidebar.clientHeight / 2 + current.offsetHeight / 2;

  // ---------- Выезжающее меню (< 1024px) ----------
  if (!toggle) return;

  const backdrop = document.createElement('div');
  backdrop.className = 'sidebar-backdrop';
  sidebar.after(backdrop);

  function setOpen(open) {
    root.classList.toggle('sidebar-open', open);
    toggle.setAttribute('aria-expanded', open);
    toggle.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
    if (open) {
      const cur = sidebar.querySelector('.is-current');
      if (cur) sidebar.scrollTop = cur.offsetTop - sidebar.clientHeight / 2;
    }
  }

  toggle.addEventListener('click', () => setOpen(!root.classList.contains('sidebar-open')));
  backdrop.addEventListener('click', () => setOpen(false));
  sidebar.addEventListener('click', e => { if (e.target.closest('a')) setOpen(false); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !e.defaultPrevented && root.classList.contains('sidebar-open')) {
      setOpen(false);
      toggle.focus();
    }
  });
  matchMedia('(min-width: 1024px)').addEventListener('change', e => { if (e.matches) setOpen(false); });

  // Ссылка «…#menu» («Меню курса» на главной и в сертификате) — на телефоне меню сразу открыто
  if (location.hash === '#menu') {
    history.replaceState(null, '', location.pathname + location.search);
    if (document.body.hasAttribute('data-mission') || !matchMedia('(min-width: 1024px)').matches) setOpen(true);
  }
})();
