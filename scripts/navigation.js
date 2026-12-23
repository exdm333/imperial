// Links use real course anchors so opening a parent in a new tab works too.
(() => {
  const I = window.Imperial;
  const ui = window.ImperialUI;
  const actions = document.querySelector('.topbar-actions');
  if (!I || !actions) return;
  if (!I.currentSlug) {
    actions.querySelector('[data-theme-toggle]').before(ui.homeHistory());
  } else {
    const trail = document.createElement('div');
    trail.className = 'course-trail';
    document.querySelector('.topbar .logo').after(trail);
    const items = [{label:'Главная', href:'/'}];
    const page = I.current;
    if (page?.module) {
      items.push({label:accountSite.nav_modules, href:'/#modules'});
      items.push({label:page.module.title, href:'/#module-' + page.module.id});
    } else if (page?.reference) {
      items.push({label:accountSite.nav_reference, href:'/#quick'});
    } else if (page?.tool) {
      items.push({label:accountSite.nav_tools, href:'/#tools'});
    }
    const label = page?.title || (I.currentSlug === I.site.certificate.slug ? I.site.certificate.title : document.title.split(' — ')[0]);
    items.push({label});
    ui.breadcrumb(trail, items);
  }

  // Existing lesson HTML lives in PostgreSQL. Enhance it in place, including edited pages.
  for (const tag of document.querySelectorAll('.tag, .badge')) {
    tag.dataset.slot = 'badge';
    tag.dataset.variant = tag.classList.contains('badge--done') ? 'default' : 'secondary';
  }
  for (const notice of document.querySelectorAll('.callout')) {
    notice.dataset.slot = 'alert';
    notice.dataset.variant = notice.classList.contains('callout--danger') ? 'destructive' : 'default';
    const title = notice.querySelector(':scope > .callout-title');
    if (title) title.dataset.slot = 'alert-title';
    // Keep inline links, raw text and paragraphs together in the second grid column.
    const body = ui.slot('div', 'alert-description');
    body.append(...[...notice.childNodes].filter(node => node !== title));
    notice.append(body);
  }
  const buttons = [
    ['.btn--gold', 'default', 'lg'],
    ['.btn--ghost', 'outline', 'lg'],
    ['.icon-btn', 'ghost', 'icon'],
    ['.link-btn', 'ghost', 'sm'],
    ['.to-top', 'outline', 'icon'],
    ['.search-trigger', 'outline', 'default'],
  ];
  for (const [selector, variant, size] of buttons) {
    for (const el of document.querySelectorAll(selector)) {
      if (!el.dataset.slot) Object.assign(el.dataset, {slot:'button', variant, size});
    }
  }
  const tabs = document.querySelector('.course-switch');
  if (tabs) {
    tabs.dataset.slot = 'toggle-group';
    for (const tab of tabs.children) tab.dataset.slot = 'toggle';
  }
})();
