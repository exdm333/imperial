'use strict';

lucide.createIcons();
const toggle = document.querySelector('#toggle');
const password = document.querySelector('#password');
const form = document.querySelector('form');
const submit = form.querySelector('.submit');
const error = form.querySelector('[role=alert]');

document.querySelector('#forgot-password').addEventListener('click', () => {
  ImperialUI.alertDialog({
    icon:'key-round', size:'sm',
    title:'Свяжитесь с администратором',
    text:'Назовите свой логин и попросите выдать новый пароль.',
    button:'Понятно',
  });
});

toggle.addEventListener('click', () => {
  const show = password.type === 'password';
  password.type = show ? 'text' : 'password';
  toggle.setAttribute('aria-pressed', String(show));
  toggle.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль');
  toggle.innerHTML = show ? '<i data-lucide="eye-off"></i>' : '<i data-lucide="eye"></i>';
  lucide.createIcons();
});

form.addEventListener('invalid', event => {
  event.preventDefault();
  const field = event.target;
  if (field !== form.querySelector('input:invalid')) return;
  field.setAttribute('aria-invalid', 'true');
  field.focus();
  ImperialUI.alert(error, {
    type:'danger', title:'Проверьте данные',
    text:field === password ? 'Введите пароль.' : 'Введите логин.',
  });
}, true);
form.addEventListener('input', event => {
  event.target.removeAttribute('aria-invalid');
  error.hidden = true;
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  submit.disabled = true;
  error.hidden = true;
  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: {'Content-Type':'application/json','X-Requested-With':'fetch'},
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    const data = await response.json();
    if (response.ok) {
      password.value = '';
      if (window.BroadcastChannel) new BroadcastChannel('imperial-auth').postMessage('login');
      location.replace(data.is_admin ? '/admin' : '/');
      return;
    }
    ImperialUI.alert(error, {type:'danger', title:'Не удалось войти', text:data.detail});
  } catch {
    ImperialUI.alert(error, {type:'danger', title:'Сервер недоступен', text:'Проверьте соединение и попробуйте ещё раз.'});
  }
  submit.disabled = false;
});

// Both movements share a single sheet. The illustration never receives form values.
const sheet = { src: '/panel/shackle.webp', width: 234, height: 261, columns: 7 };
ImperialUI.playScene?.(document.querySelector('.access-model'), {
  duration: 3050,
  rest: 2400,
  layers: {
    lock: { ...sheet, x: 414, y: 135 },
    eyes: { ...sheet, x: 180, y: 144, offset: 24 },
  },
  draw(ms, { lock, eyes }) {
    const opening = Math.min(1, ms / 910, (3050 - ms) / 910);
    lock(Math.round(24 * opening));
    const blink = Math.max(0, 1 - Math.abs(ms - 1640) / 100);
    eyes(Math.round(blink * 4));
  },
});
