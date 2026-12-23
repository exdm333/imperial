// The trail, module markers and walker all share the same SVG distance scale.
(() => {
  const trail = 'M34 178 C104 171 106 174 148 156 S219 152 255 133 S312 118 337 113 S369 98 390 97 S436 94 464 77 S501 65 521 62';
  const illustration = `
    <svg viewBox="0 0 600 200" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stop-color="var(--sky)"/><stop offset=".29" stop-color="var(--dawn)"/>
          <stop offset=".56" stop-color="var(--haze)"/>
        </linearGradient>
        <radialGradient id="glow">
          <stop stop-color="#fff5c3"/><stop offset=".25" stop-color="var(--glow)" stop-opacity=".7"/>
          <stop offset="1" stop-color="var(--glow)" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="massif" x2=".12" y2=".92">
          <stop stop-color="var(--slope)"/><stop offset="1" stop-color="var(--rock)"/>
        </linearGradient>
        <linearGradient id="gold" x2=".1" y2="1">
          <stop stop-color="#fff4b8"/><stop offset=".46" stop-color="var(--trail)"/>
          <stop offset="1" stop-color="#df7219"/>
        </linearGradient>
        <path id="star" d="M0-5 1-1 4 0 1 1 0 5-1 1-4 0-1-1Z"/>
        <path id="pine" d="M-1 0v-6l-9 1 6-10-4 1 6-11-3 1L0-39 6-23l-4-2 6 11-4-1 6 10-9-1v6Z"/>
        <g id="grove">
          <use href="#pine" transform="scale(.68)"/><use href="#pine" x="9"/>
          <use href="#pine" transform="translate(22 2) scale(.8)"/>
          <use href="#pine" transform="translate(29 0) scale(.5)"/>
        </g>
      </defs>

      <rect width="600" height="200" fill="url(#sky)"/>
      <ellipse cx="187" cy="82" rx="150" ry="107" fill="url(#glow)"/>
      <circle cx="187" cy="82" r="31" fill="#fff5c4"/>
      <g fill="#fff2cd" class="ascent-stars">
        <path d="M14 25h2M69 52h1M131 17h1M165 38h1M219 15h1M286 44h2M308 13h1M348 32h1M393 52h1M430 15h2M492 36h1M585 10h1"
          stroke="#fff" stroke-width="1.5" stroke-linecap="round" opacity=".8"/>
        <use href="#star" x="63" y="21"/><use href="#star" x="249" y="34"/>
        <use href="#star" x="382" y="21"/><use href="#star" x="461" y="46"/>
      </g>
      <g class="ascent-cloud" fill="#fff9eb" opacity=".44">
        <path d="M-48 53 24 52 33 49 53 48 68 42 79 42 96 48 112 48 120 51 149 53ZM73 60l55-2 63 3Z"/>
        <path d="M302 52 355 49 381 42 404 43 415 47 432 48 448 52ZM375 59l48-2 58 2Z"/>
      </g>
      <path d="M216 53q6-2 9 2 2-6 10-6M237 60q3-1 6 1 1-3 6-4M231 41q4-1 6 2 1-4 6-4"
        fill="none" stroke="#382d32" stroke-linecap="round" stroke-width="1.6"/>

      <!-- Distant snow and a valley of pines in silhouette -->
      <path fill="var(--peaks)" d="M0 65 29 89 66 66 84 78 99 72 151 105 170 95 185 102 214 85 229 94 275 64 302 76 331 50 373 81 407 63 453 89 513 71 544 88 600 50V200H0Z"/>
      <path fill="var(--ice)" d="M39 83 66 66 84 78 99 72 124 88 100 79 99 84 85 82 66 74 68 80 61 76ZM230 93 275 64 302 76 331 50 373 81 336 63 343 74 328 65 308 83 312 76 293 83 274 72 263 82 262 78Z"/>
      <path fill="var(--slope)" d="M0 107 25 86 41 93 56 85 105 108 147 114 167 131 212 109 232 112 253 94 273 87 317 111 377 70 396 78 421 62 450 90 475 80 600 105V200H0Z"/>
      <path fill="var(--ridge)" d="M0 103 49 112 89 131 117 132 147 143 185 147 215 136 235 135 283 110 343 125V200H0Z"/>
      <g fill="var(--ridge)">
        <use href="#grove" transform="translate(0 120) scale(.79)"/><use href="#grove" transform="translate(27 121) scale(.55)"/>
        <use href="#grove" transform="translate(51 131) scale(.67)"/><use href="#grove" transform="translate(95 139) scale(.46)"/>
        <use href="#grove" transform="translate(128 145) scale(.34)"/><use href="#grove" transform="translate(218 141) scale(.36)"/>
      </g>

      <!-- Foreground ridgeline and the summit -->
      <path fill="url(#massif)" d="M0 150 44 168 84 160 108 154 126 154 171 137 201 127 218 134 238 130 284 99 303 104 318 96 331 101 375 79 396 89 411 85 437 74 454 74 485 53 498 57 516 50 544 50 570 71 600 91V200H0Z"/>
      <path fill="var(--rock)" opacity=".72" d="M95 200 157 163 134 187 193 172 235 152 206 181 298 151 366 114 332 158 389 135 457 91 436 119 380 155 344 200ZM462 200 513 106 535 92 544 50 570 71 600 91V200Z"/>
      <path fill="var(--slope)" d="M163 200 232 171 213 189 259 177 235 200ZM318 200 350 165 433 131 386 163 377 159 343 200ZM386 200 501 77 468 129 481 120 427 200ZM535 149 547 87 576 119 549 104Z"/>
      <path fill="var(--ice)" d="M253 120 284 99 303 104 318 96 331 101 314 102 301 111 284 105ZM339 97 375 79 396 89 379 88 367 95 371 87ZM397 90 437 74 454 74 485 53 498 57 516 50 544 50 570 71 600 91 558 77 566 85 541 72 525 79 516 74 483 91 489 77 451 96 459 83 427 85 433 81Z"/>
      <path fill="#fff" opacity=".43" d="M490 88 509 66 531 72 504 76 499 99 498 85 473 113ZM544 50 570 71 600 91 558 77 566 85 541 72Z"/>
      <g fill="var(--rock)">
        <use href="#grove" transform="translate(-7 164) scale(1.48)"/><use href="#grove" transform="translate(77 163) scale(.78)"/>
        <use href="#grove" transform="translate(102 161) scale(.56)"/><use href="#grove" transform="translate(160 149) scale(.62)"/>
        <use href="#grove" transform="translate(262 128) scale(.48)"/><use href="#grove" transform="translate(332 107) scale(.4)"/>
        <path d="M0 189 39 195 94 191 161 200H0ZM406 200 469 170 511 162 558 145 600 133V200Z"/>
        <use href="#grove" transform="translate(467 180) scale(.76)"/><use href="#grove" transform="translate(507 178) scale(1.48)"/>
        <use href="#grove" transform="translate(556 158) scale(2)"/>
      </g>

      <g class="ascent-cheer" fill="url(#gold)">
        <use href="#star" transform="translate(527 14) scale(1.5)"/>
        <use href="#star" transform="translate(586 45) scale(1.7)"/>
        <use href="#star" transform="translate(562 8) scale(1)"/>
      </g>
      <path d="M543 56V14" stroke="#192032" stroke-width="4" stroke-linecap="round"/>
      <path d="M544 56V14" stroke="#fce2ac" stroke-width="1.6"/>
      <path class="ascent-flag" fill="url(#gold)" stroke="#612d10" stroke-width="1.3"
        d="M544 15c12-6 20 7 39 0l-9 12 7 8c-17 6-26-6-37 0Z"/>

      <g fill="none" stroke-linecap="round">
        <path d="${trail}" stroke="#111a2b" stroke-width="10"/>
        <path d="${trail}" stroke="#eef3fc" stroke-width="3.6" stroke-dasharray="6 7"/>
        <path d="${trail}" class="ascent-path" stroke="var(--trail)" stroke-width="6" pathLength="1" stroke-dasharray="1" />
      </g>
      <g class="ascent-stops" fill="#fff4db" stroke="#111a2b" stroke-width="3"/>
      <g class="ascent-hiker" stroke-linecap="round" stroke-linejoin="round">
        <circle cy="-24" r="44" fill="url(#glow)" opacity=".34"/>
        <ellipse rx="18" ry="3" fill="#02091c" opacity=".55"/>
        <g stroke="#14182a" fill="none" stroke-width="9">
          <path class="ascent-leg" id="back-leg"/>
          <use href="#back-leg" stroke="#50647e" stroke-width="5"/>
          <path class="ascent-leg" id="front-leg"/>
          <use href="#front-leg" stroke="#839eb1" stroke-width="5"/>
        </g>
        <g fill="#ac6135" stroke="#171727" stroke-width="2">
          <path class="ascent-boot" d="M-4-6H3L8-3V0H-4Z"/>
          <path class="ascent-boot" d="M-4-6H3L8-3V0H-4Z"/>
        </g>
        <g class="ascent-body" stroke="#171727" stroke-width="1.6">
          <path fill="#d67021" d="M5-39 16-28 12-24 0-30Z"/>
          <path fill="#e99c65" d="M-1-46 11-46 14-40 12-40 11-36H2Z"/>
          <path fill="#262036" d="M-2-45H5L2-40H-2Z"/>
          <path fill="url(#gold)" d="M-4-44Q-2-57 8-53L13-48 18-47 18-45Z"/>
          <path fill="url(#gold)" d="M-8-39Q1-42 9-35L6-23Q5-19-9-22Z"/>
          <path fill="#bf5335" d="M-17-23V-37Q-15-41-7-39L-6-21H-15Z"/>
          <rect x="-18" y="-42" width="13" height="7" rx="3.5" fill="#f3d09d"/>
          <path d="M-15-29H-10" stroke="#ffb987"/>
          <path class="ascent-pole" stroke-width="3"/>
          <g class="ascent-arm">
            <path d="M1-35 4-26 15-27" fill="none" stroke-width="9"/>
            <path d="M1-35 4-26 12-27" fill="none" stroke="var(--trail)" stroke-width="5.5"/>
          </g>
        </g>
      </g>
    </svg>`;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const meters = new WeakMap();
  let instance = 0;

  function mount(meter) {
    // Scope paint servers and instanced trees to this copy of the illustration.
    const prefix = 'ascent-' + (++instance) + '-';
    meter.innerHTML = illustration.replaceAll('id="', 'id="' + prefix)
      .replaceAll('href="#', 'href="#' + prefix).replaceAll('url(#', 'url(#' + prefix);
    const path = meter.querySelector('.ascent-path');
    const length = path.getTotalLength();
    const hiker = meter.querySelector('.ascent-hiker');
    const body = hiker.querySelector('.ascent-body');
    const arm = body.querySelector('.ascent-arm');
    const pole = body.querySelector('.ascent-pole');
    const legs = hiker.querySelectorAll('.ascent-leg');
    const boots = hiker.querySelectorAll('.ascent-boot');

    // Modules have different lengths. Place each stop at the actual lesson count.
    let count = 0;
    const markers = meter.querySelector('.ascent-stops');
    const stops = Imperial.site.modules.slice(0, -1).map(module => {
      count += module.lessons.length;
      const fraction = count / Imperial.lessons.length;
      const {x, y} = path.getPointAtLength(fraction * length);
      const dot = document.createElementNS(path.namespaceURI, 'circle');
      dot.setAttribute('class', 'ascent-stop');
      dot.setAttribute('r', 6.5);
      dot.setAttribute('cx', x);
      dot.setAttribute('cy', y);
      markers.append(dot);
      return {dot, fraction};
    });

    let shown = 0, target = 0, frame = null, onPaint;
    function paint(value, stride = 0) {
      // Sample the local slope before writing styles or changing the geometry.
      const distance = value * length;
      const {x, y} = path.getPointAtLength(distance);
      const a = path.getPointAtLength(Math.max(0, distance - 8));
      const b = path.getPointAtLength(Math.min(length, distance + 8));
      const slope = (b.y - a.y) / (b.x - a.x);
      const angle = Math.atan(slope) * 180 / Math.PI;

      shown = value;
      meter.style.setProperty('--fraction', value);
      meter.classList.toggle('is-complete', value === 1);
      path.setAttribute('stroke-dashoffset', 1 - value);
      for (const {dot, fraction} of stops) dot.classList.toggle('is-passed', value >= fraction);

      // Tie the gait to distance, including when a reset reverses an animation.
      const phase = distance * Math.PI / 26;
      const swing = Math.sin(phase) * stride;
      const lift = Math.cos(phase) * stride;
      const rise = 1.8 * lift ** 2;
      hiker.setAttribute('transform', `translate(${x} ${y})`);
      body.setAttribute('transform', `translate(0 ${-rise})`);
      const reach = 14 - 10 * swing;
      const grip = -27 + 5 * swing;
      arm.setAttribute('transform', `rotate(${swing * 19} 1 -35)`);
      const tip = reach * slope + rise + Math.min(0, lift * 5);
      pole.setAttribute('d', `M${15 - 3 * swing} ${grip} L${reach} ${tip}`);
      for (let i = 0; i < 2; i++) {
        const side = i ? 1 : -1;
        const foot = side * (6 * (1 - stride) + 10 * swing);
        const step = Math.max(0, side * lift);
        const height = foot * slope - 7 * step;
        const knee = foot / 2 + 2 + 6 * step;
        legs[i].setAttribute('d', `M0 ${-21 - rise} L${knee} ${-13 + height/2} L${foot} ${height - 4}`);
        boots[i].setAttribute('transform', `translate(${foot} ${height}) rotate(${angle})`);
      }
      onPaint?.(value);
    }

    function finish() {
      cancelAnimationFrame(frame);
      frame = null;
      paint(target);
    }

    function animate() {
      if (reduced.matches || document.hidden || target === shown) return finish();
      if (!meter.classList.contains('is-visible')) return;
      cancelAnimationFrame(frame);
      const start = performance.now(), from = shown;
      const duration = 420 + 2800 * Math.abs(target - from);
      function advance(now) {
        const t = Math.max(0, (now - start) / duration);
        if (t >= 1) return finish();
        const eased = t * t * (3 - 2 * t);
        paint(from + (target - from) * eased, Math.min(1, 7 * t, 7 * (1 - t)));
        frame = requestAnimationFrame(advance);
      }
      frame = requestAnimationFrame(advance);
    }

    paint(0);
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(([entry]) => {
        meter.classList.toggle('is-visible', entry.isIntersecting);
        if (entry.isIntersecting) animate();
        else if (frame !== null) finish();
      });
      observer.observe(meter);
    } else meter.classList.add('is-visible');
    reduced.addEventListener('change', animate);
    return (value, label) => {
      onPaint = label;
      if (frame !== null && value === target) return;
      target = Math.max(0, Math.min(1, value));
      animate();
    };
  }

  window.ImperialAscent = {
    update(meter, value, onPaint) {
      if (!meters.has(meter)) meters.set(meter, mount(meter));
      meters.get(meter)(value, onPaint);
    },
  };
})();
