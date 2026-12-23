// Updates stay synchronous. An interrupted animation always reveals the latest DOM.
(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const active = new WeakMap();
  const tokens = getComputedStyle(document.documentElement);
  const timing = {
    duration: parseFloat(tokens.getPropertyValue('--motion')),
    easing: tokens.getPropertyValue('--motion-ease').trim(),
  };

  function play(el, frames) {
    const animation = el.animate(frames, timing);
    active.set(el, animation);
    animation.onfinish = animation.oncancel = () => {
      if (active.get(el) === animation) active.delete(el);
    };
  }

  function enabled(el) {
    return el?.isConnected && !reduced.matches && !document.hidden && el.animate;
  }

  function enter(el) {
    if (!enabled(el)) return;
    active.get(el)?.cancel();
    play(el, {opacity:[0, 1], translate:['0 5px', 'none']});
  }

  // Animate between measured sizes, including auto-height content and rapid reversals.
  function swap(el, update, fade = true) {
    if (!enabled(el)) return update();
    const before = el.offsetHeight;
    const previous = active.get(el);
    const opacity = previous ? getComputedStyle(el).opacity : .55;
    previous?.cancel();
    const result = update();
    const after = el.offsetHeight;
    if (!after || (!fade && before === after)) return result;
    const frames = fade ? {opacity:[opacity, 1]} : {};
    if (before !== after) {
      frames.height = [before + 'px', after + 'px'];
      frames.overflow = ['clip', 'clip'];
    }
    play(el, frames);
    return result;
  }

  function settle() {
    for (const animation of document.getAnimations()) {
      if (active.get(animation.effect?.target) === animation) animation.cancel();
    }
  }
  window.addEventListener('beforeprint', settle);
  reduced.addEventListener('change', () => { if (reduced.matches) settle(); });
  ImperialUI.motion = {enter, swap, resize:(el, update) => swap(el, update, false)};
})();
