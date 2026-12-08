// Текущий год в футере
(function () {
  document.querySelectorAll('.year').forEach(el => { el.textContent = new Date().getFullYear(); });
})();
