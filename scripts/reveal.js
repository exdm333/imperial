// Появление блоков при прокрутке: [data-reveal] и [data-stagger] (см. styles/animations.css)
(function () {
  const STEP_MS = 90;      // задержка между элементами в [data-stagger]
  const DURATION_MS = 600; // длительность появления одного элемента

  const items = document.querySelectorAll('[data-reveal], [data-stagger]');

  document.querySelectorAll('[data-stagger]').forEach(group => {
    [...group.children].forEach((child, i) => child.style.setProperty('--i', Math.min(i, 4)));
  });

  function show(el) {
    el.classList.add('is-visible');
    if (el.hasAttribute('data-stagger')) {
      const total = Math.min(el.children.length, 5) * STEP_MS + DURATION_MS;
      setTimeout(() => el.classList.add('is-done'), total);
    }
  }

  if (!('IntersectionObserver' in window)) {
    items.forEach(show);
    return;
  }

  let delivered = false;
  const observer = new IntersectionObserver(entries => {
    delivered = true;
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      show(entry.target);
      observer.unobserve(entry.target);
    });
  // threshold 0: высокие блоки (карточки столбиком на телефоне) не добирали до доли видимости
  }, { threshold: 0, rootMargin: '0px 0px 160px 0px' });

  items.forEach(el => observer.observe(el));

  // Страховка: если браузер так и не сообщил о видимости (сбой, экономия энергии),
  // показываем всё без анимации — лучше так, чем пустые места на странице
  if (items.length) setTimeout(() => { if (!delivered) items.forEach(show); }, 1500);
})();
