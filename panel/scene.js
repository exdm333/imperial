// Frame zero is the static HTML image. All other frames replace only the
// moving regions rendered by Blender, including their transparent pixels.
ImperialUI.playScene = (stage, { layers, draw, duration, rest, trigger }) => {
  if (!stage || !window.IntersectionObserver || navigator.connection?.saveData) return;
  const poster = stage.querySelector('img');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return;

  const sheets = new Map();
  function track({ src, x, y, width, height, columns, offset = 0 }) {
    if (!sheets.has(src)) {
      const image = new Image();
      image.src = window.accountProfile?.previewImages?.[src] || src;
      sheets.set(src, image);
    }
    const sheet = sheets.get(src);
    let previous = 0;
    return index => {
      if (previous === index) return;
      previous = index;
      const tile = offset + index - 1;
      const sx = index ? (tile % columns) * width : x;
      const sy = index ? Math.floor(tile / columns) * height : y;
      context.clearRect(x, y, width, height);
      context.drawImage(index ? sheet : poster, sx, sy, width, height, x, y, width, height);
    };
  }

  let visible = false, ready = false;
  let frame = null, pause = null;
  const tracks = {};
  const active = () => visible && motion.matches && !document.hidden;

  function play() {
    if (!active() || !canvas.isConnected || frame !== null) return;
    // Hover, focus or a tap can end the pause without starting a second loop.
    clearTimeout(pause);
    pause = null;
    const began = performance.now();
    function tick(now) {
      const ms = Math.max(0, now - began);
      draw(Math.min(ms, duration), tracks);
      if (ms < duration) {
        frame = requestAnimationFrame(tick);
      } else {
        frame = null;
        pause = setTimeout(play, rest);
      }
    }
    frame = requestAnimationFrame(tick);
  }

  async function sync() {
    stage.parentElement.classList.toggle('is-running', active());
    if (!active()) {
      cancelAnimationFrame(frame);
      clearTimeout(pause);
      frame = pause = null;
      if (canvas.isConnected) {
        for (const reset of Object.values(tracks)) reset(0);
        if (!motion.matches) stage.replaceChildren(poster);
      }
      return;
    }
    if (!sheets.size) {
      for (const [name, layer] of Object.entries(layers)) tracks[name] = track(layer);
      try {
        await Promise.all([poster, ...sheets.values()].map(image => image.decode()));
      } catch {
        return; // A missing frame sheet must never hide the poster.
      }
      canvas.width = poster.naturalWidth;
      canvas.height = poster.naturalHeight;
      context.drawImage(poster, 0, 0);
      ready = true;
    }
    if (!ready || !active()) return;
    if (!canvas.isConnected) stage.replaceChildren(canvas);
    if (pause === null) play();
  }

  new IntersectionObserver(entries => {
    visible = entries.at(-1).isIntersecting;
    sync();
  }).observe(stage);
  motion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  stage.addEventListener('pointerenter', play);
  stage.addEventListener('pointerdown', play);
  trigger?.addEventListener('pointerenter', play);
  trigger?.addEventListener('focus', play);
};
