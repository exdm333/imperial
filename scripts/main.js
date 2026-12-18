// [файл, нужный элемент, исключающий элемент]. Этот список читает и sw.js.
(function () {
  const interactive = '.quiz, [data-trainer], [data-barcode], [data-salary]';
  const modules = [
    ['site-data.js'], ['core.js'], ['notify.js'], ['lock.js'], ['theme.js'],
    ['sidebar.js', '.sidebar'], ['toc.js', '.doc-content'], ['find.js', '.doc-content', interactive + ', .glossary'],
    ['glossary.js', 'dl.glossary'], ['details.js', '.doc-content :is(details, h2, h3)'], ['pager.js', '.pager'],
    ['search.js'], ['games.js', '.quiz [data-type="game"]'], ['quiz.js', '.quiz'],
    ['hub.js', '[data-hub-modules]'], ['road.js', '.road'], ['climb.js', '[data-hub-modules]'],
    ['rules.js', '[data-hub-modules]'], ['scroll.js'], ['footer.js', '.footer'],
    ['certificate.js', '[data-certificate]'], ['lesson.js', '.doc-content', interactive],
    ...['intro', 'shift', 'lost', 'dialog', 'mastery'].map(pack =>
      ['missions/' + pack + '.js', '[data-mission="' + pack + '"]']),
    ['mission.js', '[data-mission]'], ['reveal.js'], ['counter.js', '[data-count], [data-hub-modules], [data-certificate]'],
    ['lightbox.js', '.shot-img'], ['checklist.js', '.checklist'], ['cells.js', '[data-cell-helper]'],
    ['vendor/qrcode.js', '[data-barcode]'], ['barcode.js', '[data-barcode]'],
    ['trainer.js', '[data-trainer]'], ['salary.js', '[data-salary]'], ['pwa.js'],
  ];
  if (typeof document === 'undefined') {
    self.scriptFiles = modules.map(([name]) => 'scripts/' + name);
    return;
  }
  const base = document.currentScript.src.replace(/[^/]*$/, '');
  window.IMPERIAL_ROOT = base.replace(/scripts\/$/, '');

  // Обычные скрипты работают и через file://. Сохраняем порядок даже при параллельной загрузке.
  for (const [name, selector, exclude] of modules) {
    if (selector && !document.querySelector(selector)) continue;
    if (exclude && document.querySelector(exclude)) continue;
    const script = document.createElement('script');
    script.src = base + name;
    script.async = false;
    document.head.appendChild(script);
  }
})();
