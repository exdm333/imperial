// Главная, «Модули»: маршрут обучения. Кружки — модули из scripts/site-data.js, кольцо вокруг кружка —
// прогресс модуля, золотая линия между кружками — пройденный путь, «Вы здесь» — текущий модуль.
// Когда блок показался на экране, кольца заполняются по очереди, линии дотягиваются до следующего модуля.
// При новом прогрессе всё плавно доезжает до нового состояния.
// В ряд, пока на модуль хватает ширины (ROW_MIN), иначе — столбиком.
(function () {
  const I = window.Imperial;
  const route = document.querySelector('[data-hub-road]');
  if (!I || !route) return;

  const modules = I.site.modules;
  const n = modules.length;
  if (!n) return;
  const ROW_MIN = 94; // px на модуль — меньше уже тесно, переходим в столбик

  route.innerHTML = `<ol class="route-list">${modules.map((module, i) => `
    <li class="route-stop" style="--k:${i}">
      <a class="route-link-area" href="#">
        <span class="route-node" aria-hidden="true">
          <svg viewBox="0 0 48 48" focusable="false">
            <circle class="route-ring-track" cx="24" cy="24" r="21" pathLength="100"/>
            <circle class="route-ring" cx="24" cy="24" r="21" pathLength="100"/>
          </svg>
          <span class="route-num"></span>
        </span>
        <span class="route-text"><b>${module.title}</b><small></small></span>
        <span class="route-here"></span>
      </a>
      ${i < n - 1 ? '<span class="route-line" aria-hidden="true"><i></i></span>' : ''}
    </li>`).join('')}</ol>`;

  const stops = [...route.querySelectorAll('.route-stop')];

  function update() {
    const next = I.progress.next();
    const overall = I.progress.overall();
    route.classList.toggle('is-finished', overall.percent >= 100);

    stops.forEach((stop, i) => {
      const module = modules[i];
      const s = I.progress.moduleStats(module);
      const complete = s.done === s.total;
      const current = Boolean(next && next.module === module);
      const last = i === n - 1;
      const locked = I.progress.isModuleLocked(module);
      stop.classList.toggle('is-done', complete);
      stop.classList.toggle('is-locked', locked);
      stop.classList.toggle('is-empty', !s.done);
      stop.classList.toggle('is-current', current);
      // Готовые числа для CSS: смещение кольца (из 100) и доля заполнения линии
      stop.style.setProperty('--off', 100 - s.percent);
      stop.style.setProperty('--f', s.percent / 100);

      const link = stop.querySelector('.route-link-area');
      link.href = I.url((I.progress.next(module) || module.lessons[0]).slug);
      link.setAttribute('aria-label', `Модуль ${i + 1}: ${module.title}, ${locked ? 'пока закрыт' : `пройдено ${s.done} из ${s.total}`}${current ? ' — вы здесь' : ''}`);
      stop.querySelector('.route-num').innerHTML = complete ? I.icon('check') : locked ? I.icon('lock') : last ? I.icon('graduation') : i + 1;
      stop.querySelector('.route-text small').textContent = `${s.done} из ${s.total}`;
      stop.querySelector('.route-here').textContent = current
        ? 'Вы здесь'
        : last && overall.percent >= 100 ? 'Финиш!' : '';
    });
  }

  function layout() {
    route.classList.toggle('is-column', route.clientWidth / n < ROW_MIN);
  }

  const details = route.closest('details');
  if (details) {
    details.open = details.clientWidth >= ROW_MIN * n;
    details.addEventListener('toggle', layout);
  }
  update();
  layout();
  document.addEventListener('imperial:progress', update);
  if ('ResizeObserver' in window) new ResizeObserver(layout).observe(route);
  else window.addEventListener('resize', layout);

  // Кольца и линии заполняются, когда маршрут показался на экране
  const start = () => route.classList.add('is-started');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      io.disconnect();
      start();
    }, { threshold: 0.01 });
    io.observe(route);
  } else {
    start();
  }
})();
