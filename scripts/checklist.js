// Чек-лист: прогресс и сохранение отметок в браузере (отдельно для каждой страницы)
(function () {
  const boxes = document.querySelectorAll('.checklist input[type="checkbox"]');
  if (!boxes.length) return;

  const KEY = 'imperial-checklist:' + location.pathname;
  const fill = document.querySelector('.progress-fill');
  const text = document.querySelector('.progress-text');
  const reset = document.querySelector('.checklist-reset');

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }

  function save() {
    const state = {};
    boxes.forEach((cb, i) => { if (cb.checked) state[i] = true; });
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* не сохраняем */ }
  }

  function updateProgress() {
    const done = [...boxes].filter(cb => cb.checked).length;
    if (fill) fill.style.width = (done / boxes.length * 100) + '%';
    if (text) text.textContent = `${done} / ${boxes.length}`;
  }

  const saved = load();
  boxes.forEach((cb, i) => {
    cb.checked = Boolean(saved[i]);
    cb.addEventListener('change', () => {
      save();
      updateProgress();
    });
  });

  if (reset) reset.addEventListener('click', () => {
    boxes.forEach(cb => { cb.checked = false; });
    try { localStorage.removeItem(KEY); } catch (e) { /* ничего */ }
    updateProgress();
  });

  updateProgress();
})();
