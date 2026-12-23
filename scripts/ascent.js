// The stair treads cycle under the employee. Their engraved side panels
// follow the course, so a walking cycle never advances the lesson counter.
(() => {
  // Orthographic projection and frame layout from artwork/stairs.py.
  const run = 70.34, rise = 25.2, stride = 16;
  const offset = n => `translate(${n * run} ${-n * rise})`;
  const definitions = `
    <defs>
      <linearGradient id="tread" x2="0.22" y2="1">
        <stop stop-color="#161922"/><stop offset=".36" stop-color="#414652"/>
        <stop offset="1" stop-color="#787e89"/>
      </linearGradient>
      <linearGradient id="edge" x2=".95" y2=".3">
        <stop stop-color="#aa6920"/><stop offset=".28" stop-color="#ffecb3"/>
        <stop offset=".67" stop-color="#f8bd46"/><stop offset="1" stop-color="#915010"/>
      </linearGradient>
      <linearGradient id="slate" x2=".28" y2="1">
        <stop stop-color="#545866"/><stop offset=".28" stop-color="#343946"/>
        <stop offset=".68" stop-color="#242836"/><stop offset="1" stop-color="#10121b"/>
      </linearGradient>
      <linearGradient id="metal" x2=".8" y2=".5">
        <stop stop-color="#995309"/><stop offset=".38" stop-color="#ffda78"/>
        <stop offset=".76" stop-color="#efac32"/><stop offset="1" stop-color="#9f5209"/>
      </linearGradient>
      <radialGradient id="sole-shadow">
        <stop stop-color="#090810" stop-opacity=".85"/><stop offset="1" stop-color="#090810" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="aura">
        <stop stop-color="#ffca59" stop-opacity=".24"/><stop offset="1" stop-color="#ffb723" stop-opacity="0"/>
      </radialGradient>
      <g id="stair-tread" stroke-linejoin="round">
        <path d="M-65 13 3 21 4 52 -65 44Z" fill="#141724"/>
        <path d="M-66 12 4 20 4 36 -66 28Z" fill="url(#slate)" stroke="#090b14" stroke-width="2"/>
        <path d="M-65 17 4 25 4 30 -65 22Z" fill="url(#edge)"/>
        <path d="M-66 15 0-24 66-15 2 23Z" fill="url(#tread)" stroke="#898b91" stroke-width="1.5"/>
        <path d="M-64 15 2 23" stroke="#dedde2" stroke-width="2"/>
        <path d="M-54 14 5-21" stroke="url(#edge)" stroke-width="4"/>
      </g>
      <path id="stair-star" d="M0-12 Q1-1 10 0 Q1 1 0 12 Q-1 1-10 0 Q-1-1 0-12" fill="currentColor"/>
    </defs>`;

  function engraving(i) {
    return `<g transform="${offset(i)} translate(-31 80) skewY(7)" class="engraving">
      <rect x="-35" y="-44" width="70" height="450" rx="5" class="step-face"/>
      <path d="M-32 390V-36H32" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="2"/>
      <path d="M33-33V390" stroke="#090a12" stroke-opacity=".38" stroke-width="2"/>
      <text y="12" text-anchor="middle">${String(i+1).padStart(2, '0')}</text>
    </g>`;
  }

  function build(meter, total) {
    const poster = meter.querySelector('img').src;
    const steps = Array.from({length:total}, (_, i) => i);
    const prize = document.querySelector('.tour-stage .trophy');
    const treads = steps.map(i => `<use href="#stair-tread" transform="${offset(i)}"/>`).join('');
    meter.innerHTML = `
      <svg viewBox="-500 0 1000 460" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        ${definitions}
        <g class="stair-camera">
          <ellipse cy="-122" rx="364" ry="245" fill="url(#aura)"/>
          <g class="stair-orbit" fill="none" stroke="currentColor">
            <ellipse cy="-126" rx="330" ry="83" transform="rotate(-17 0 -126)" opacity=".34"/>
            <ellipse cy="-126" rx="360" ry="102" transform="rotate(-17 0 -126)"
                     opacity=".33" stroke-dasharray="6 9" stroke-width="2"/>
            <circle cx="224" cy="-132" r="6" fill="currentColor"/>
            <circle cx="-192" cy="-137" r="4" fill="currentColor"/>
            <use href="#stair-star" x="143" y="-211"/>
            <use href="#stair-star" x="-159" y="-75"/>
          </g>
          <g class="stair-wall">
            <path d="M-700-29 -65 48 0 9 -700-77Z" fill="url(#tread)" stroke="#737781"/>
            ${steps.map(engraving).join('')}
            <use href="#stair-tread" transform="${offset(total-1)}"/>
            <g class="stair-flight">${treads}</g>
            <path d="M-700-29 -66 48V260H-700Z" fill="url(#slate)"/>
            <path d="M-700-25 -66 52" stroke="url(#edge)" stroke-width="5"/>
            <g transform="${offset(total-1)}">
              <path d="M3 23 650 102V400H3Z" fill="url(#slate)"/>
              <path d="M3 23 650 102 650 56 66-15Z" fill="url(#tread)" stroke="#737781"/>
              <path d="M3 27 650 106" stroke="url(#edge)" stroke-width="5"/>
              <g class="stair-prize">
                <ellipse cx="134" cy="21" rx="72" ry="15" fill="url(#sole-shadow)"/>
                <image x="72" y="-200" width="228" height="228"/>
                <use href="#stair-star" x="170" y="-118"/>
                <use href="#stair-star" x="84" y="-148"/>
              </g>
            </g>
          </g>
          <ellipse cy="9" cx="-29" rx="91" ry="25" fill="url(#sole-shadow)" transform="rotate(-15)"/>
          <svg class="stair-walker" x="-128" y="-304" width="256" height="384" overflow="hidden">
            <image width="256" height="384"/>
          </svg>
        </g>
      </svg>`;
    const camera = meter.querySelector('.stair-camera');
    const wall = meter.querySelector('.stair-wall');
    const plates = wall.querySelectorAll('.engraving');
    const flight = wall.querySelector('.stair-flight');
    const walker = meter.querySelector('.stair-walker image');
    const toggle = meter.parentElement.querySelector('.walk-toggle');
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const sheet = new Image();
    let visible = false, paused = false, complete = false, ready = false;
    let last = 0, elapsed = 0, painted, request;

    function pose(frame) {
      if (frame === painted) return;
      const moving = frame >= 0;
      if (painted === undefined || moving !== (painted >= 0)) {
        walker.setAttribute('href', moving ? sheet.src : poster);
        walker.setAttribute('width', moving ? 2048 : 256);
        walker.setAttribute('height', moving ? 1536 : 384);
      }
      painted = frame;
      walker.setAttribute('x', moving ? -256 * (frame % 8) : 0);
      walker.setAttribute('y', moving ? -384 * Math.floor(frame / 8) : 0);
      flight.setAttribute('transform', offset(moving ? -(frame % stride) / stride : 0));
    }
    function tick(now) {
      if (last) elapsed += Math.min(80, now - last);
      last = now;
      pose(Math.floor(elapsed / 42) % (2 * stride));
      request = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(request);
      last = 0;
      const allowed = !complete && !still.matches && !navigator.connection?.saveData;
      toggle.hidden = !(allowed && ready);
      if (!allowed) {
        elapsed = 0;
        pose(-1);
        return;
      }
      if (!visible || paused || document.hidden) return;
      if (ready) request = requestAnimationFrame(tick);
      else if (!sheet.src) {
        const path = '/assets/store/walk.webp';
        sheet.src = window.accountProfile?.previewImages?.[path] || path;
        sheet.decode().then(() => { ready = true; sync(); }).catch(() => { /* Keep the poster. */ });
      }
    }

    pose(-1);
    toggle.onclick = () => {
      paused = !paused;
      toggle.classList.toggle('is-paused', paused);
      toggle.setAttribute('aria-label', paused ? 'Продолжить анимацию' : 'Приостановить анимацию');
      sync();
    };
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(entries => {
        visible = entries.at(-1).isIntersecting;
        sync();
      }).observe(meter);
    }
    still.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);

    return done => {
      const current = Math.min(done, Math.max(0, total - 1));
      const fraction = total ? done / total : 0;
      complete = done === total;
      meter.classList.toggle('is-complete', complete);
      if (complete && prize) wall.querySelector('.stair-prize image').setAttribute('href', prize.src);
      camera.style.transform = `translate(${-144 + 212 * fraction}px, ${340 - 45 * fraction}px)`;
      wall.style.transform = `translate(${-run * current}px, ${rise * current}px)`;
      plates.forEach((plate, i) => {
        plate.classList.toggle('current', i === current);
        plate.classList.toggle('passed', i < done);
      });
      sync();
    };
  }
  const scenes = new WeakMap();
  window.ImperialAscent = {
    update(meter, done, total) {
      if (!scenes.has(meter)) scenes.set(meter, build(meter, total));
      scenes.get(meter)(done);
    },
  };
})();
