// Плавное раскрытие <details>: частые вопросы (.faq) и оглавление над текстом (.toc-inline).
// В .faq открыт только один вопрос — остальные закрываются (аккордеон).
(function () {
  const SELECTOR = '.faq details, details.toc-inline, .course-module, .guide';
  const native = CSS.supports('(interpolate-size:allow-keywords) and selector(details::details-content)');
  const DURATION = 320;
  const EASING = 'cubic-bezier(.2, .7, .25, 1)';
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const running = new WeakMap(); // details → { opening, anims }

  function content(details) {
    return [...details.children].filter(el => el.tagName !== 'SUMMARY');
  }

  // Анимацию могли отменить снаружи (toc.js закрывает оглавление при переходе по ссылке)
  function getState(details) {
    const state = running.get(details);
    if (state && state.anims[0].playState !== 'running') {
      running.delete(details);
      details.style.overflow = '';
      details.classList.remove('is-closing');
      return null;
    }
    return state;
  }

  function toggle(details, opening) {
    const state = getState(details);
    if (state && state.opening === opening) return;
    if (!state && details.open === opening) return;

    // Начинаем с текущего положения — при повторном нажатии анимация разворачивается без рывка
    const startHeight = details.offsetHeight;
    const parts = content(details);
    const startOpacity = parts.map(el => getComputedStyle(el).opacity);
    if (state) state.anims.forEach(a => a.cancel());

    details.open = true;
    const borders = details.offsetHeight - details.clientHeight;
    const endHeight = opening
      ? details.offsetHeight
      : details.querySelector(':scope > summary').offsetHeight + borders;

    details.style.overflow = 'hidden';
    // [open] снимается только в конце — класс нужен, чтобы значок повернулся сразу
    details.classList.toggle('is-closing', !opening);
    const options = { duration: DURATION, easing: EASING, fill: 'forwards' };
    const anims = [
      details.animate({ height: [startHeight + 'px', endHeight + 'px'] }, options),
      ...parts.map((el, i) => el.animate({
        opacity: [startOpacity[i], opening ? 1 : 0],
        transform: [opening && !state ? 'translateY(-6px)' : 'none', 'none'],
      }, options)),
    ];
    running.set(details, { opening, anims });

    anims[0].onfinish = () => {
      details.open = opening;
      details.style.overflow = '';
      details.classList.remove('is-closing');
      anims.forEach(a => a.cancel());
      running.delete(details);
    };
  }

  function isOpen(details) {
    const state = getState(details);
    return state ? state.opening : details.open;
  }

  document.addEventListener('click', e => {
    const summary = e.target.closest('summary');
    const details = summary && summary.parentElement;
    if (!details || !details.matches(SELECTOR)) return;

    const opening = !isOpen(details);
    const group = details.closest('.faq');
    if (opening && group) {
      group.querySelectorAll(':scope > details').forEach(other => {
        if (other === details || !isOpen(other)) return;
        if (native || reduceMotion.matches) other.open = false;
        else toggle(other, false);
      });
    }

    if (native || reduceMotion.matches) return;
    e.preventDefault();
    toggle(details, opening);
  });
})();
