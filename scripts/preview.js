// Runs only in the editor's offline, opaque-origin sandbox. Give the learner
// the progress needed to open this page, with no access to the admin session.
(() => {
  const {catalog, page, state, site} = window.accountProfile;
  const parentOrigin = new URL(document.baseURI).origin;
  window.IMPERIAL_ROOT = parentOrigin + '/';
  window.SITE = catalog;
  window.accountSite = site;
  const lessons = catalog.modules.flatMap(module => module.lessons);
  const index = lessons.findIndex(lesson => lesson.slug === page);
  const done = Object.fromEntries(lessons.slice(0, Math.max(0, index)).map(lesson => [lesson.slug, Date.now()]));
  state['imperial-progress'] = JSON.stringify({done, quiz:{}});
  window.accountStorage = {
    getItem: key => state[key] ?? null,
    setItem(key, value) { state[key] = value; },
    removeItem(key) { delete state[key]; },
    flush: async () => {},
    navigate() {},
  };

  function show(node, smooth = false) {
    const top = node ? node.getBoundingClientRect().top + scrollY - document.querySelector('.topbar').offsetHeight - 16 : 0;
    window.scrollTo({top, behavior:smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant'});
  }
  // Capture the original nodes before course widgets add controls and headings.
  const quiz = document.querySelector('.quiz');
  const blocks = quiz ? quiz.querySelectorAll(':scope > .quiz-q') :
    document.querySelectorAll('.doc-content > *, body.home main > *');
  window.addEventListener('message', event => {
    if (event.source !== parent || event.origin !== parentOrigin) return;
    const {type, theme, index, smooth} = event.data || {};
    if (type === 'preview-block') show(blocks[index], smooth);
    if (type === 'preview-theme' && ['light', 'dark'].includes(theme)) {
      const key = 'imperial-theme';
      accountStorage.setItem(key, theme);
      window.dispatchEvent(Object.assign(new Event('account-change'), {key}));
    }
  });

  function stay(event) {
    const link = event.target.closest('a[href]');
    if (!link) return;
    event.preventDefault();
    const href = link.getAttribute('href');
    if (href.startsWith('#')) show(document.getElementById(href.slice(1)), true);
  }
  for (const type of ['click', 'auxclick', 'dragstart']) window.addEventListener(type, stay, true);
})();
