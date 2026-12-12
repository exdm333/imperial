// Главная: человек поднимается в гору по мере прокрутки (сцена в «Пути обучения», index.html).
// Положение на тропе догоняет прокрутку с плавной инерцией, а шаги считаются по пройденному пути:
// листаете — идёт (назад — разворачивается и спускается), остановились — останавливается.
// Точки 1–3 и флаг на вершине подсвечивают четыре шага .journey под сценой,
// а линия между шагами заполняется, пока человек идёт от точки к точке.
// Кадры рисуются, только пока сцена на экране и человек ещё в движении.
(function () {
  const scene = document.querySelector('[data-climb]');
  if (!scene) return;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const VIEW_W = 1200;          // ширина viewBox сцены
  const FIGURE_H = 40;          // рост человечка в единицах сцены
  const MIN_FIGURE_PX = 22;     // на узком экране человечек не становится мельче
  const STRIDE = 13;            // длина полушага в единицах сцены
  const CHECKPOINTS = [0.1, 0.37, 0.67, 1]; // доля пути до каждой точки; последняя — вершина
  const REACH_GAP = 0.002;      // точка считается достигнутой чуть заранее: прокрутка редко попадает ровно в 1

  const svg = scene.querySelector('svg');
  const trail = scene.querySelector('[data-climb-trail]');
  const done = scene.querySelector('[data-climb-done]');
  const climber = scene.querySelector('[data-climber]');
  const body = climber.querySelector('[data-climber-body]');
  const torso = climber.querySelector('[data-torso]');
  const legs = [...climber.querySelectorAll('[data-leg]')].map(g => ({ g, knee: g.querySelector('[data-knee]') }));
  const arms = [...climber.querySelectorAll('[data-arm]')].map(g => ({ g, elbow: g.querySelector('[data-elbow]'), pole: g.querySelector('[data-pole]') }));
  const flag = scene.querySelector('[data-climb-flag]');
  const sun = scene.querySelector('[data-climb-sun]');
  const layers = [...scene.querySelectorAll('[data-climb-depth]')].map(g => ({ g, depth: Number(g.dataset.climbDepth) }));
  const steps = [...document.querySelectorAll('.journey > li')];
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
  const fixed = n => Math.round(n * 100) / 100;

  // Точки тропы заранее: getPointAtLength на каждом кадре заметно дороже
  const total = trail.getTotalLength();
  const SAMPLES = 600;
  const lut = Array.from({ length: SAMPLES + 1 }, (_, i) => trail.getPointAtLength(total * i / SAMPLES));
  function pointAt(p) {
    const f = clamp(p, 0, 1) * SAMPLES;
    const i = Math.min(Math.floor(f), SAMPLES - 1);
    const a = lut[i], b = lut[i + 1], t = f - i;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }
  function directionAt(p) {
    const a = pointAt(p - 0.003), b = pointAt(p + 0.003);
    return { dx: b.x - a.x, dy: b.y - a.y };
  }

  done.style.strokeDasharray = `${total} ${total}`;

  // Точки 1–3 на тропе; четвёртая — флаг на вершине
  const pointsLayer = scene.querySelector('[data-climb-points]');
  const markers = CHECKPOINTS.map((p, i) => {
    const pt = pointAt(p);
    if (i === CHECKPOINTS.length - 1) return { el: flag, pt };
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('class', 'climb-point');
    g.innerHTML = `<circle class="climb-point-ring" r="13"/><circle class="climb-point-dot" r="10"/><text class="climb-point-num" y="3.8">${i + 1}</text>`;
    pointsLayer.appendChild(g);
    return { el: g, pt };
  });
  const reached = markers.map(() => false);
  const fills = steps.map(() => -1); // доля заполнения линии от шага к следующему (--f в hub.css)

  // Масштаб человечка и отметок: на телефоне сцена ужимается, а они остаются различимыми
  let scale = 1;
  function resize() {
    const width = svg.getBoundingClientRect().width || VIEW_W;
    scale = Math.max(1, MIN_FIGURE_PX / (FIGURE_H * width / VIEW_W));
    markers.forEach(m => m.el.setAttribute('transform', `translate(${fixed(m.pt.x)} ${fixed(m.pt.y)}) scale(${fixed(scale)})`));
  }

  // 0 — верх сцены у нижнего края экрана, 1 — середина сцены поднялась на треть экрана
  function scrollTarget() {
    const r = scene.getBoundingClientRect();
    const vh = window.innerHeight;
    return clamp((vh * 0.95 - r.top) / (vh * 0.6 + r.height / 2), 0, 1);
  }

  let pos = 0;          // где человечек сейчас (доля пути)
  let phase = 0;        // фаза шага
  let facing = 1;       // 1 — смотрит вправо, −1 — влево; промежуточные значения — разворот
  let heading = 1;
  let lean = 8;

  function render() {
    const pt = pointAt(pos);
    const dir = directionAt(pos);
    const s = Math.sin(phase), c = Math.cos(phase);

    // Вверх по склону наклоняется сильнее
    const travelDx = Math.abs(dir.dx) || 1;
    const climbing = clamp(-dir.dy / travelDx, -1, 1.5);
    lean += (6 + climbing * 7 - lean) * 0.15;

    climber.setAttribute('transform', `translate(${fixed(pt.x)} ${fixed(pt.y)}) scale(${fixed(facing * scale)} ${fixed(scale)})`);
    body.setAttribute('transform', `translate(0 ${fixed(1.5 * Math.abs(s))})`);
    torso.setAttribute('transform', `rotate(${fixed(lean)} 0 -17)`);

    // Ноги: бедро вперёд — отрицательный угол; колено сгибается, пока нога летит вперёд
    legs.forEach((leg, i) => {
      const k = i === 0 ? -1 : 1; // дальняя нога — в противофазе
      const thigh = 26 * s * k;
      const knee = 4 + 38 * Math.max(0, c * k);
      leg.g.setAttribute('transform', `translate(0 -17) rotate(${fixed(-thigh)})`);
      leg.knee.setAttribute('transform', `translate(0 9) rotate(${fixed(knee)})`);
    });
    // Руки — навстречу ногам; палка в ближней руке всегда смотрит в землю
    arms.forEach((arm, i) => {
      const k = i === 0 ? -1 : 1;
      const swing = 22 * s * k;
      const elbow = -24 - 8 * Math.max(0, s * -k);
      arm.g.setAttribute('transform', `translate(1 -29) rotate(${fixed(swing)})`);
      arm.elbow.setAttribute('transform', `translate(0 7) rotate(${fixed(elbow)})`);
      if (arm.pole) arm.pole.setAttribute('transform', `translate(0 6) rotate(${fixed(-(lean + swing + elbow))})`);
    });

    done.style.strokeDashoffset = fixed(total * (1 - pos));

    // Параллакс: облака и дальний хребет смещаются, солнце поднимается вместе с человеком
    layers.forEach(l => l.g.setAttribute('transform', `translate(${fixed((0.5 - pos) * l.depth)} 0)`));
    sun.setAttribute('transform', `translate(0 ${fixed((1 - pos) * 70)})`);

    CHECKPOINTS.forEach((p, i) => {
      const now = pos >= p - REACH_GAP;
      if (now === reached[i]) return;
      reached[i] = now;
      markers[i].el.classList.toggle('is-reached', now);
      if (steps[i]) steps[i].classList.toggle('is-reached', now);
    });

    // Линия доходит до следующего шага в тот же момент, когда человек доходит до его точки
    steps.forEach((li, i) => {
      if (i >= CHECKPOINTS.length - 1) return;
      const f = Math.round(clamp((pos - CHECKPOINTS[i]) / (CHECKPOINTS[i + 1] - REACH_GAP - CHECKPOINTS[i]), 0, 1) * 1000) / 1000;
      if (f === fills[i]) return;
      fills[i] = f;
      li.style.setProperty('--f', f);
    });
  }

  if (reduceMotion.matches) {
    resize();
    pos = 1;
    render();
    window.addEventListener('resize', resize);
    return;
  }

  let frame = 0, last = 0, visible = false;

  function tick(now) {
    frame = 0;
    const dt = last ? Math.min(now - last, 50) : 16;
    last = now;

    const target = scrollTarget();
    const prev = pos;
    // Догоняем прокрутку плавно, но не быстрее «бега» — иначе ноги замелькают
    let delta = (target - pos) * (1 - Math.exp(-dt / 170));
    const maxStep = dt * 0.0008;
    delta = clamp(delta, -maxStep, maxStep);
    pos += delta;
    if (Math.abs(target - pos) < 0.0004) pos = target;

    const moved = Math.abs(pos - prev) * total;
    if (moved > 0.02) {
      phase += moved * Math.PI / (STRIDE * scale);
      const dir = directionAt(pos);
      heading = (dir.dx >= 0 ? 1 : -1) * (delta >= 0 ? 1 : -1);
    } else {
      // Остановился — ноги плавно встают рядом
      const rest = Math.round(phase / Math.PI) * Math.PI;
      phase += (rest - phase) * (1 - Math.exp(-dt / 90));
    }
    facing += (heading - facing) * (1 - Math.exp(-dt / 60));
    if (Math.abs(heading - facing) < 0.01) facing = heading;

    render();

    const resting = Math.abs(phase - Math.round(phase / Math.PI) * Math.PI) < 0.01;
    if (visible && (pos !== target || !resting || facing !== heading)) frame = requestAnimationFrame(tick);
    else last = 0;
  }

  function kick() {
    if (visible && !frame) frame = requestAnimationFrame(tick);
  }

  resize();
  pos = scrollTarget(); // открыли страницу посередине — человечек сразу на своём месте
  render();

  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', () => { resize(); kick(); });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      visible = entries[entries.length - 1].isIntersecting;
      kick();
    }, { rootMargin: '80px 0px' }).observe(scene);
  } else {
    visible = true;
  }
})();
