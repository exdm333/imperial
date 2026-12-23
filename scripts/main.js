// [файл, нужный элемент, исключающий элемент].
(function () {
  const interactive = '.quiz, [data-trainer], [data-barcode], [data-salary]';
  const modules = [
    ['site-data.js'], ['core.js'], ['navigation.js'], ['notify.js'], ['lock.js'],
    ['sidebar.js', '.sidebar'], ['toc.js', '.doc-content'], ['find.js', '.doc-content', interactive + ', .glossary'],
    ['glossary.js', 'dl.glossary'], ['details.js', '.course-overview, .doc-content :is(details, h2, h3)'], ['pager.js', '.pager'],
    ['search.js'], ['games.js', '.quiz [data-type="game"]'], ['quiz.js', '.quiz'],
    ['hub.js', '.course-overview'], ['profile.js', '[data-profile]'], ['scroll.js'], ['footer.js', '.footer'],
    ['certificate.js', '[data-certificate]'], ['lesson.js', '.doc-content', interactive],
    ['reveal.js'], ['counter.js', '[data-count], [data-hub-modules], [data-certificate]'],
    ['lightbox.js', '.shot-img'], ['checklist.js', '.checklist'], ['cells.js', '[data-cell-helper]'],
    ['vendor/qrcode.js', '[data-barcode]'], ['barcode.js', '[data-barcode]'],
    ['trainer.js', '[data-trainer]'], ['salary.js', '[data-salary]'],
  ];
  function resolve(root) {
    return modules.filter(([,selector,exclude]) =>
      (!selector || root.querySelector(selector)) && (!exclude || !root.querySelector(exclude))
    ).map(([name]) => name);
  }
  // The editor packages these same modules for an offline, sandboxed iframe.
  if (document.currentScript.hasAttribute('data-resolver')) {
    window.resolveCourseScripts = resolve;
    return;
  }
  const version = new URL(document.currentScript.src).search;
  const base = document.currentScript.src.replace(/[^/]*$/, '');
  window.IMPERIAL_ROOT = base.replace(/scripts\/$/, '');

  // Сохраняем порядок даже при параллельной загрузке.
  for (const name of resolve(document)) {
    const script = document.createElement('script');
    script.src = base + name + version;
    script.async = false;
    document.head.appendChild(script);
  }
})();
