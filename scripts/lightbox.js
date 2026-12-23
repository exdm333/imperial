// Скриншоты (.shot-img) открываются на весь экран по нажатию
(function () {
  const images = document.querySelectorAll('.shot-img');
  if (!images.length) return;

  const box = document.createElement('div');
  box.className = 'lightbox';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.innerHTML = '<button class="lightbox-close" data-slot="button" data-size="icon-lg" data-variant="secondary" aria-label="Закрыть"><span class="icon icon--x" aria-hidden="true"></span></button><img alt="">';
  document.body.appendChild(box);

  const full = box.querySelector('img');
  const closeBtn = box.querySelector('.lightbox-close');
  let opener = null;

  function open(img) {
    opener = img;
    full.src = img.currentSrc || img.src;
    full.alt = img.alt;
    box.classList.add('is-open');
    document.documentElement.style.overflow = 'hidden';
    closeBtn.focus();
  }

  function close() {
    box.classList.remove('is-open');
    document.documentElement.style.overflow = '';
    if (opener) opener.focus();
  }

  images.forEach(img => {
    img.tabIndex = 0;
    img.addEventListener('click', () => open(img));
    img.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open(img);
      }
    });
  });

  box.addEventListener('click', close);
  // Tab не уводит фокус на страницу за затемнением — в окне одна кнопка
  box.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    closeBtn.focus();
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !box.classList.contains('is-open')) return;
    e.preventDefault();
    close();
  }, true);
})();
