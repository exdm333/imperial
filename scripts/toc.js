// Оглавление страницы урока: справа на ПК, раскрывающийся блок над текстом на телефоне.
// Также: «# »-ссылки у заголовков и строка над заголовком (модуль · урок N из M · время чтения).
(function () {
  const I = window.Imperial;
  const article = document.querySelector('.doc-content');
  if (!I || !article) return;

  // ---------- Строка над заголовком ----------
  const h1 = article.querySelector('h1');
  const page = I.current;
  if (h1 && page) {
    const minutes = page.minutes || I.estimateMinutes(article);
    const parts = [];

    if (page.reference) {
      parts.push(`<span>${I.site.reference.title}</span>`);
    } else if (page.tool) {
      parts.push(`<span>${I.site.tools.title}</span>`);
    } else {
      parts.push(`<span>Модуль ${page.moduleIndex + 1} · ${page.module.title}</span>`);
      parts.push(`<span class="muted">${page.type === 'quiz' ? 'Тест' : `Урок ${page.index + 1} из ${page.module.lessons.length}`}</span>`);
    }
    if (page.type !== 'quiz' && !page.tool && !I.locked) parts.push(`<span class="muted">≈ ${minutes} мин</span>`);

    const eyebrow = document.createElement('div');
    eyebrow.className = 'doc-eyebrow';
    eyebrow.innerHTML = parts.join('');
    h1.before(eyebrow);
  }

  // ---------- Заголовки ----------
  const headings = I.assignHeadingIds(article);
  const items = headings.map(h => ({ id: h.id, level: h.tagName.toLowerCase(), text: h.textContent.trim() }));

  headings.forEach(h => {
    const anchor = document.createElement('a');
    anchor.className = 'heading-anchor';
    anchor.href = '#' + h.id;
    anchor.setAttribute('aria-label', 'Ссылка на этот раздел');
    anchor.innerHTML = I.icon('link');
    h.appendChild(anchor);
  });

  if (items.length < 2) return;

  const listHtml = items
    .map(item => `<li class="toc-${item.level}"><a href="#${item.id}">${I.escapeHtml(item.text)}</a></li>`)
    .join('');

  const aside = document.querySelector('.toc');
  if (aside) aside.innerHTML = `<div class="toc-title">На этой странице</div><ul class="toc-list">${listHtml}</ul>`;

  const inline = document.createElement('details');
  inline.className = 'toc-inline';
  inline.innerHTML = `<summary>На этой странице</summary><ul class="toc-list">${listHtml}</ul>`;
  headings[0].before(inline);
  // Закрываем сразу, без анимации, — иначе прокрутка к разделу промахнётся
  inline.addEventListener('click', e => {
    if (!e.target.closest('a')) return;
    inline.getAnimations({ subtree: true }).forEach(a => a.cancel());
    inline.style.overflow = '';
    inline.classList.remove('is-closing');
    inline.open = false;
  });

  // ---------- Подсветка текущего раздела ----------
  const links = document.querySelectorAll('.toc-list a');
  let ticking = false;

  function update() {
    const offset = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h')) + 40 || 100;
    let active = null;
    for (const h of headings) {
      if (h.getBoundingClientRect().top - offset <= 0) active = h.id;
      else break;
    }
    // getAttribute, а не a.hash: hash отдаёт кириллицу закодированной (%D0%BF…) и не совпал бы с id
    links.forEach(a => a.classList.toggle('is-active', a.getAttribute('href') === '#' + active));
    ticking = false;
  }

  window.addEventListener('scroll', () => {
    if (!ticking) {
      requestAnimationFrame(update);
      ticking = true;
    }
  }, { passive: true });
  update();
})();
