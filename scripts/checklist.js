// Чек-лист: прогресс и сохранение отметок в профиле (отдельно для каждой страницы).
// Отметки хранятся по тексту пункта, а не по порядку — новый пункт в середине списка не сдвигает старые.
(function () {
  const boxes = [...document.querySelectorAll('.checklist input[type="checkbox"]')];
  if (!boxes.length) return;

  const I = window.Imperial;
  const KEY = 'imperial-checklist:' + I.currentSlug;
  // Ищем внутри .checklist-bar: в боковом меню выше по странице есть своя .progress-fill
  const bar = document.querySelector('.checklist-bar') || document;
  const fill = bar.querySelector('.progress-fill');
  const text = bar.querySelector('.progress-text');
  const reset = bar.querySelector('.checklist-reset');
  const labelOf = cb => (cb.closest('label') || cb.parentNode).textContent.trim();

  function load() {
    return JSON.parse(accountStorage.getItem(KEY)) || {};
  }

  function save() {
    const state = {};
    boxes.forEach(cb => { if (cb.checked) state[labelOf(cb)] = true; });
    try {
      accountStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) { /* не сохраняем */ }
  }

  function updateProgress() {
    const done = boxes.filter(cb => cb.checked).length;
    if (fill) fill.style.width = (done / boxes.length * 100) + '%';
    if (text) text.textContent = `${done} / ${boxes.length}`;
  }

  const saved = load();
  boxes.forEach(cb => {
    cb.checked = Boolean(saved[labelOf(cb)]);
    cb.addEventListener('change', () => {
      save();
      updateProgress();
    });
  });

  if (reset) reset.addEventListener('click', () => {
    boxes.forEach(cb => { cb.checked = false; });
    try {
      accountStorage.removeItem(KEY);
    } catch (e) { /* ничего */ }
    updateProgress();
  });

  updateProgress();
})();
