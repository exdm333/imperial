// «Набегающие» цифры: <div class="stat-value" data-count="120" data-suffix=" ₽">120 ₽</div>
// Атрибуты: data-count — число, data-prefix / data-suffix — текст до/после, data-decimals — знаков после запятой
(function () {
  const DURATION_MS = 1400;
  const els = [...document.querySelectorAll('[data-count]')]
    .filter(el => !isNaN(parseFloat(el.dataset.count)));
  if (!els.length) return;

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function format(el, value) {
    const decimals = parseInt(el.dataset.decimals || '0', 10);
    const number = value.toLocaleString('ru-RU', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    return (el.dataset.prefix || '') + number + (el.dataset.suffix || '');
  }

  function run(el) {
    const target = parseFloat(el.dataset.count);
    if (reduceMotion) {
      el.textContent = format(el, target);
      return;
    }
    const start = performance.now();
    function frame(now) {
      const t = Math.min((now - start) / DURATION_MS, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = format(el, target * eased);
      if (t < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  if (!('IntersectionObserver' in window)) {
    els.forEach(run);
    return;
  }

  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      run(entry.target);
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.5 });

  els.forEach(el => observer.observe(el));
})();
