// Футер главной страницы. Строится из scripts/site-data.js:
//   прогресс и «Продолжить», модули, справочник и инструменты, полезные ссылки, контакты (SITE.contacts),
//   подсказки (горячие клавиши, вход в аккаунт) и текущий год.
// Заполняет <footer class="footer"> в index.html; на страницах уроков футера нет.
// Должен загружаться до reveal.js — колонки появляются по очереди через data-stagger.
(function () {
  const I = window.Imperial;
  const footer = document.querySelector('.footer');
  if (!footer) return;
  const year = new Date().getFullYear();
  if (!I) {
    footer.querySelectorAll('.year').forEach(el => { el.textContent = year; });
    return;
  }

  const site = I.site;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const external = url => (/^https?:/.test(url) ? ' target="_blank" rel="noopener noreferrer"' : '');
  const plural = (n, one, few, many) => {
    const d = n % 10, h = n % 100;
    return d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
  };

  // ---------- Части, которые меняются вместе с прогрессом ----------
  function progressHtml() {
    const overall = I.progress.overall();
    const next = I.progress.next();
    return `
      <div class="footer-progress-head"><span>${I.escapeHtml(accountSite.progress_label)}</span><b>${overall.percent}%</b></div>
      <div class="progress"><div class="progress-fill" style="width:${overall.percent}%"></div></div>
      <small>Пройдено ${overall.done} из ${overall.total} ${plural(overall.total, 'урока', 'уроков', 'уроков')} и тестов</small>
      ${next
        ? `<a class="footer-next" href="${I.url(next.slug)}"><span>${overall.done ? 'Продолжить' : 'Начать'}<b>${next.title}</b></span>${I.icon('arrow-right')}</a>`
        : I.certificateUrl
          ? `<a class="footer-next is-done" href="${I.certificateUrl}">${I.icon('graduation')}<span>Обучение пройдено<b>Получить сертификат</b></span>${I.icon('arrow-right')}</a>
             <a class="footer-menu" href="${I.url(I.lessons[0].slug)}#menu">${I.icon('list-checks')}Меню курса — повторить уроки</a>`
          : `<div class="footer-next is-done">${I.icon('graduation')}<span>Обучение пройдено<b>Так держать!</b></span></div>`}`;
  }

  function modulesHtml() {
    return site.modules.map((module, i) => {
      const stats = I.progress.moduleStats(module);
      const target = I.progress.next(module) || module.lessons[0];
      const done = stats.done === stats.total;
      const locked = I.progress.isModuleLocked(module);
      return `<li><a href="${I.url(target.slug)}">
        <span class="footer-num${done ? ' is-done' : ''}" aria-hidden="true">${done ? I.icon('check') : locked ? I.icon('lock') : i + 1}</span>
        <span class="footer-link-text">${module.title}</span>
        <small title="Пройдено">${stats.done}/${stats.total}</small>
      </a></li>`;
    }).join('');
  }

  // ---------- Постоянные части ----------
  const pageLinks = pages => pages
    .map(page => `<li><a href="${I.url(page.slug)}">${I.icon(page.icon)}<span class="footer-link-text">${page.title}</span></a></li>`)
    .join('');

  const usefulHtml = (site.linkGroups || []).map(group => `
    <h4>${I.escapeHtml(group.title)}</h4>
    <ul class="footer-links">${group.items.map(item => `
      <li><a href="${I.escapeHtml(item.url)}"${external(item.url)}>${I.icon('arrow-up-right')}<span class="footer-link-text">${I.escapeHtml(item.title)}</span></a></li>`).join('')}
    </ul>`).join('');

  const contacts = site.contacts || [];
  const contactsHtml = contacts.length ? `
    <h4>Контакты</h4>
    <ul class="footer-contacts">${contacts.map(c => `
      <li><small>${I.escapeHtml(c.title)}</small>${c.url
        ? `<a href="${I.escapeHtml(c.url)}"${external(c.url)}>${I.escapeHtml(c.text)}</a>`
        : `<span>${I.escapeHtml(c.text)}</span>`}</li>`).join('')}
    </ul>` : '';

  const columns = [
    `<nav class="footer-col" aria-label="Обучение"><h4>Обучение</h4><ul class="footer-links" data-footer-modules>${modulesHtml()}</ul></nav>`,
    `<nav class="footer-col" aria-label="${site.reference.title}">
      <h4>${site.reference.title}</h4><ul class="footer-links">${pageLinks(I.reference)}</ul>
      ${I.tools.length ? `<h4>${site.tools.title}</h4><ul class="footer-links">${pageLinks(I.tools)}</ul>` : ''}
    </nav>`,
  ];
  if (usefulHtml || contactsHtml) columns.push(`<div class="footer-col">${usefulHtml}${contactsHtml}</div>`);

  footer.innerHTML = `
    <div class="container">
      <div class="footer-grid" style="--cols:${columns.length}" data-stagger>
        <div class="footer-brand">
          <a href="${I.home}" class="logo logo--lg">${I.escapeHtml(accountSite.brand)}</a>
          <div class="hero-line"></div>
          <p>${I.escapeHtml(accountSite.footer_text.replaceAll('IMPERIAL PVZ', () => accountSite.brand))}</p>
          <div class="footer-progress" data-footer-progress>${progressHtml()}</div>
        </div>
        ${columns.join('')}
      </div>

      <ul class="footer-hints" data-stagger>
        <li class="is-keys"><kbd>Ctrl</kbd><kbd>K</kbd><span>поиск по сайту</span></li>
        <li class="is-keys"><kbd>Ctrl</kbd><kbd>F</kbd><span>поиск внутри урока</span></li>
        <li>${I.icon('smartphone')}<span>Для работы нужен интернет</span></li>
        <li>${I.icon('shield')}<span>Прогресс хранится в вашем профиле</span></li>
        <li>${I.icon('help')}<span>Не уверены — спросите старшего смены</span></li>
      </ul>

      <div class="footer-bottom">
        <span>© <span class="year">${year}</span> ${I.escapeHtml(accountSite.brand)}${accountSite.footer_note ? ' · ' + I.escapeHtml(accountSite.footer_note) : ''}</span>
        <span class="footer-bottom-links">
          <a href="${I.home}">Главная</a>
          <button type="button" data-search-open>Поиск</button>
          <button type="button" data-footer-top>Наверх ${I.icon('arrow-up')}</button>
        </span>
      </div>
    </div>`;

  footer.querySelector('[data-footer-top]').addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
  });

  const progressEl = footer.querySelector('[data-footer-progress]');
  const modulesEl = footer.querySelector('[data-footer-modules]');
  document.addEventListener('imperial:progress', () => {
    progressEl.innerHTML = progressHtml();
    modulesEl.innerHTML = modulesHtml();
  });
})();
