(() => {
  const I = window.Imperial;
  const footer = document.querySelector('.footer');
  if (!footer || !I) return;
  const esc = I.escapeHtml;
  const groups = I.site.linkGroups.map(group => `<div><h3>${esc(group.title)}</h3>
      ${group.items.map(item => `<a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.title)} ${I.icon('arrow-up-right')}</a>`).join('')}</div>`);
  if (I.site.contacts.length) {
    groups.push('<div><h3>Контакты</h3>' + I.site.contacts.map(c =>
      `<p>${esc(c.title)} · ${c.url ? `<a href="${esc(c.url)}">${esc(c.text)}</a>` : esc(c.text)}</p>`
    ).join('') + '</div>');
  }
  footer.innerHTML = `<div class="container">
    <div><h3>${esc(accountSite.brand)}</h3>
      <p>${esc(accountSite.footer_text.replaceAll('IMPERIAL PVZ', () => accountSite.brand))}</p>
      <p>© ${new Date().getFullYear()} ${esc(accountSite.brand)} ${esc(accountSite.footer_note)}</p>
    </div>${groups.join('')}
    <button type="button" class="link-btn" data-slot="button" data-variant="link" data-size="sm">Наверх ${I.icon('arrow-up')}</button>
  </div>`;
  footer.querySelector('button').onclick = () => window.scrollTo({top:0});
})();
