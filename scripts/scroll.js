// Полоса прогресса чтения и кнопка «наверх»
(function () {
  const bar = document.querySelector('.scroll-progress');
  const toTop = document.querySelector('.to-top');
  const actions = document.querySelector('.topbar-actions');
  if (toTop && actions) {
    // На телефоне плавающая кнопка перекрывала ответы теста и поля инструментов.
    const mobile = matchMedia('(max-width: 1023px)');
    const place = () => mobile.matches ? actions.prepend(toTop) : document.body.append(toTop);
    place();
    mobile.addEventListener('change', place);
  }
  let ticking = false;

  function update() {
    const y = window.scrollY;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (bar) bar.style.transform = `scaleX(${max > 0 ? Math.min(y / max, 1) : 0})`;
    if (toTop) {
      const visible = y > window.innerHeight;
      toTop.classList.toggle('is-shown', visible);
      toTop.tabIndex = visible ? 0 : -1;
    }
    ticking = false;
  }

  window.addEventListener('scroll', () => {
    if (!ticking) {
      requestAnimationFrame(update);
      ticking = true;
    }
  }, { passive: true });
  window.addEventListener('resize', update);

  if (toTop) toTop.addEventListener('click', () => window.scrollTo({ top: 0 }));

  update();
})();
