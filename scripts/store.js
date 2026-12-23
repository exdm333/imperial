// The complete still loads with the page. Only the moving regions of the
// Blender scene need additional frames. See artwork/store.py for the crops.
(() => {
  const stage = document.querySelector('.store-model');
  if (!stage || !window.IntersectionObserver || navigator.connection?.saveData) return;
  const poster = stage.querySelector('img');
  const start = document.querySelector('[data-hub-continue]');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return;

  // Frame zero comes from the poster. The other poses are arranged in rows.
  function track(name, x, y, width, height, columns) {
    const sheet = new Image();
    sheet.src = '/assets/store/' + name + '.webp';
    let previous = 0;
    function draw(index) {
      if (previous === index) return;
      previous = index;
      const col = (index - 1) % columns;
      const row = Math.floor((index - 1) / columns);
      context.clearRect(x, y, width, height);
      context.drawImage(index ? sheet : poster, index ? col * width : x, index ? row * height : y,
        width, height, x, y, width, height);
    }
    return { draw, ready: sheet.decode() };
  }

  let visible = false;
  let frame, attendant, door;
  const active = () => visible && motion.matches && !document.hidden;
  const progress = t => Math.max(0, Math.min(1, t));

  function welcome() {
    if (!active() || !canvas.isConnected || frame) return;
    const began = performance.now();
    function tick(now) {
      const ms = now - began;
      const swing = progress(Math.min(ms, 3250 - ms) / 850);
      door.draw(Math.round(8 - 8 * Math.cos(Math.PI * swing)));
      const wave = progress((ms - 280) / 1550);
      const blink = Math.round(4 * Math.sin(Math.PI * progress((ms - 2020) / 180)));
      attendant.draw(blink ? 16 + blink : Math.round(8 - 8 * Math.cos(4 * Math.PI * wave)));
      frame = ms < 3250 ? requestAnimationFrame(tick) : null;
    }
    frame = requestAnimationFrame(tick);
  }

  async function sync() {
    if (!active()) {
      cancelAnimationFrame(frame);
      frame = null;
      if (canvas.isConnected) {
        attendant.draw(0);
        door.draw(0);
      }
      return;
    }
    if (canvas.isConnected) return welcome();
    if (attendant) return;
    attendant = track('greeting', 36, 270, 276, 228, 5);
    door = track('door', 528, 252, 264, 396, 4);
    try {
      await Promise.all([poster.decode(), attendant.ready, door.ready]);
    } catch {
      return; // A missing frame sheet must never hide the poster.
    }
    canvas.width = poster.naturalWidth;
    canvas.height = poster.naturalHeight;
    context.drawImage(poster, 0, 0);
    stage.replaceChildren(canvas);
    welcome();
  }

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(stage);
  motion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  stage.addEventListener('pointerenter', welcome);
  stage.addEventListener('pointerdown', welcome);
  start.addEventListener('pointerenter', welcome);
  start.addEventListener('focus', welcome);
})();
