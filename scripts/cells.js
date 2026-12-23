// Тренажёр похожих ячеек: <div data-cell-helper><input><div data-cell-result></div></div>
// По номеру ячейки показывает, с какими номерами её могли перепутать.
(function () {
  const boxes = document.querySelectorAll('[data-cell-helper]');
  if (!boxes.length) return;

  const ORDINALS = ['первая', 'вторая', 'третья', 'четвёртая', 'пятая'];

  function variants(s) {
    const seen = new Set([s]);
    const take = list => list.filter(v => v && v !== '0' && !(v.length > 1 && v[0] === '0') && !seen.has(v) && seen.add(v));
    const groups = [];

    const n = parseInt(s, 10);
    groups.push(['Соседние номера', take([n - 2, n - 1, n + 1, n + 2].filter(v => v > 0).map(String))]);

    for (let i = 0; i < s.length; i++) {
      const list = [];
      for (let d = 0; d <= 9; d++) list.push(s.slice(0, i) + d + s.slice(i + 1));
      groups.push([`Другая ${ORDINALS[i] || i + 1 + '-я'} цифра`, take(list)]);
    }

    const missing = [];
    for (let i = 0; i < s.length; i++) missing.push(s.slice(0, i) + s.slice(i + 1));
    groups.push(['Пропущена цифра', take(missing)]);

    const swapped = [];
    for (let i = 0; i < s.length - 1; i++) swapped.push(s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2));
    groups.push(['Переставлены цифры', take(swapped)]);

    return groups.filter(g => g[1].length);
  }

  boxes.forEach(box => {
    const input = box.querySelector('input');
    input.dataset.slot = 'input';
    const out = box.querySelector('[data-cell-result]');

    let previous;
    function show(html) {
      if (previous === html) return;
      previous = html;
      ImperialUI.motion.swap(out, () => { out.innerHTML = html; });
    }

    function render() {
      const raw = input.value.trim();
      const valid = /^\d{1,5}$/.test(raw) && Number(raw) > 0;
      input.setAttribute('aria-invalid', String(Boolean(raw) && !valid));
      if (!valid) {
        show('<p class="muted">Введите номер ячейки цифрами, например 233.</p>');
        return;
      }
      const value = String(parseInt(raw, 10)); // «033» — это ячейка 33
      // Значения — только цифры, поэтому вставка через innerHTML безопасна
      show(variants(value).map(([title, list]) => `
        <div class="cell-group">
          <div class="cell-group-title">${title}</div>
          <div class="cell-chips">${list.map(v => `<span class="cell-chip" data-slot="badge" data-variant="secondary">${v}</span>`).join('')}</div>
        </div>`).join(''));
    }

    input.addEventListener('input', render);
    render();
  });
})();
