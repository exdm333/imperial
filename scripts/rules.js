// Главная: «Золотые правила» — цепочка одной смены.
// Правила стоят зигзагом (на телефоне — столбиком), через их номера проходит золотая нить.
// При прокрутке нить прорисовывается, искра на её конце доходит до правила — оно зажигается.
// Когда цепочка замкнута, по всем номерам пробегает волна света.
// Нить строится по реальным координатам номеров и перестраивается при изменении размеров.
(function () {
  const root = document.querySelector('[data-rules]');
  if (!root || root.querySelectorAll('.rule-node').length < 2) return;

  const svg = root.querySelector('.rules-thread');
  const track = root.querySelector('[data-rules-track]');
  const fill = root.querySelector('[data-rules-fill]');
  const tipEl = root.querySelector('[data-rules-tip]');
  const rules = [...root.querySelectorAll('.rule')];
  const nodes = rules.map(rule => rule.querySelector('.rule-node'));
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const READ_LINE = 0.62; // нить дотягивается до этой высоты экрана (доля от верха)
  rules.forEach((rule, i) => rule.style.setProperty('--n', i));

  let points = [];    // центры номеров относительно контейнера
  let lengths = [];   // длина нити от начала до каждого номера
  let total = 0;
  let drawn = -1;

  // ---------- Геометрия ----------
  function build() {
    const box = root.getBoundingClientRect();
    points = nodes.map(node => {
      const r = node.getBoundingClientRect();
      return { x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top };
    });
    svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);

    // Плавные S-образные переходы между номерами; если номера друг под другом — прямая
    let d = `M${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const dy = (b.y - a.y) * 0.5;
      d += ` C${a.x} ${a.y + dy} ${b.x} ${b.y - dy} ${b.x} ${b.y}`;
    }
    track.setAttribute('d', d);
    fill.setAttribute('d', d);

    // Длины до каждого номера — по отдельным отрезкам
    const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.appendChild(probe);
    lengths = [0];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const dy = (b.y - a.y) * 0.5;
      probe.setAttribute('d', `M${a.x} ${a.y} C${a.x} ${a.y + dy} ${b.x} ${b.y - dy} ${b.x} ${b.y}`);
      lengths.push(lengths[i - 1] + probe.getTotalLength());
    }
    probe.remove();
    total = lengths[lengths.length - 1];
    fill.style.strokeDasharray = `${total} ${total}`;

    drawn = -1;
    update();
  }

  // Высота «линии чтения» → длина нити: внутри отрезка — пропорционально высоте
  function lengthAt(y) {
    if (y <= points[0].y) return 0;
    for (let i = 1; i < points.length; i++) {
      if (y <= points[i].y) {
        const t = (y - points[i - 1].y) / (points[i].y - points[i - 1].y || 1);
        return lengths[i - 1] + (lengths[i] - lengths[i - 1]) * t;
      }
    }
    return total;
  }

  // ---------- Отрисовка ----------
  function render(length) {
    if (Math.abs(length - drawn) < 0.5) return;
    drawn = length;
    fill.style.strokeDashoffset = total - length;

    const tip = fill.getPointAtLength(length);
    tipEl.setAttribute('transform', `translate(${tip.x} ${tip.y})`);
    root.classList.toggle('is-drawing', length > 0 && length < total);

    let last = -1;
    rules.forEach((rule, i) => {
      const lit = length >= lengths[i] - 1;
      rule.classList.toggle('is-lit', lit);
      if (lit) last = i;
    });
    rules.forEach((rule, i) => rule.classList.toggle('is-current', i === last && length < total));
    root.classList.toggle('is-complete', length >= total - 1);
  }

  function update() {
    if (!points.length) return;
    if (reduceMotion.matches) return render(total);
    const top = root.getBoundingClientRect().top;
    render(lengthAt(window.innerHeight * READ_LINE - top));
  }

  // ---------- Запуск ----------
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      update();
    });
  }, { passive: true });

  if ('ResizeObserver' in window) new ResizeObserver(build).observe(root);
  else window.addEventListener('resize', build);
  reduceMotion.addEventListener('change', update);
  root.classList.add('is-ready');
  build();
})();
