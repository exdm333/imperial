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
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let target = 0;
  let progress = 0;
  let previousTime;
  let needsMeasure = true;
  let pending = false;

  function measure() {
    const y = window.scrollY;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    target = max > 0 ? Math.max(0, Math.min(y / max, 1)) : 0;
    if (toTop) {
      const visible = y > window.innerHeight;
      toTop.classList.toggle('is-shown', visible);
      toTop.tabIndex = visible ? 0 : -1;
    }
    needsMeasure = false;
  }

  function update(now) {
    pending = false;
    if (needsMeasure) measure();
    if (!bar) return;

    // Затухание зависит от времени, а не от частоты экрана. Первый кадр ставим точно.
    if (now === undefined || reduced.matches) {
      progress = target;
    } else {
      const elapsed = previousTime === undefined ? 1000 / 60 : now - previousTime;
      progress += (target - progress) * (1 - Math.exp(-elapsed / 48));
      if (Math.abs(target - progress) * window.innerWidth < 0.25) progress = target;
    }
    bar.style.transform = `scaleX(${progress})`;
    previousTime = progress === target ? undefined : now;
    if (progress !== target) schedule();
  }

  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(update);
  }

  function refresh() {
    needsMeasure = true;
    schedule();
  }

  window.addEventListener('scroll', refresh, { passive: true });
  window.addEventListener('resize', refresh);
  if (bar && 'ResizeObserver' in window) new ResizeObserver(refresh).observe(document.body);

  if (toTop) toTop.addEventListener('click', () => window.scrollTo({ top: 0 }));

  update();
})();
