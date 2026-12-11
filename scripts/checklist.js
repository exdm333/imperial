// Чек-лист: прогресс и сохранение отметок в браузере (отдельно для каждой страницы).
// Отметки хранятся по тексту пункта, а не по порядку — новый пункт в середине списка не сдвигает старые.
(function () {
  const boxes = [...document.querySelectorAll('.checklist input[type="checkbox"]')];
  if (!boxes.length) return;

  const I = window.Imperial;
  // По имени страницы: на GitHub Pages одна страница открывается и как /checklist.html, и как /checklist
  const KEY = 'imperial-checklist:' + (I && I.currentSlug ? I.currentSlug : location.pathname);
  const LEGACY_KEY = 'imperial-checklist:' + location.pathname; // старый формат: { номер пункта: true }
  // Ищем внутри .checklist-bar: в боковом меню выше по странице есть своя .progress-fill
  const bar = document.querySelector('.checklist-bar') || document;
  const fill = bar.querySelector('.progress-fill');
  const text = bar.querySelector('.progress-text');
  const reset = bar.querySelector('.checklist-reset');
  const labelOf = cb => (cb.closest('label') || cb.parentNode).textContent.trim();

  function read(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }

  function load() {
    const saved = read(KEY);
    if (saved) return saved;
    const legacy = read(LEGACY_KEY) || {};
    const state = {};
    boxes.forEach((cb, i) => { if (legacy[i]) state[labelOf(cb)] = true; });
    return state;
  }

  function save() {
    const state = {};
    boxes.forEach(cb => { if (cb.checked) state[labelOf(cb)] = true; });
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      if (LEGACY_KEY !== KEY) localStorage.removeItem(LEGACY_KEY);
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
      localStorage.removeItem(KEY);
      localStorage.removeItem(LEGACY_KEY);
    } catch (e) { /* ничего */ }
    updateProgress();
  });

  updateProgress();
})();
