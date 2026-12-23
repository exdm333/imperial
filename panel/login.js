'use strict';

lucide.createIcons();
const toggle = document.querySelector('#toggle');
const password = document.querySelector('#password');
const form = document.querySelector('form');
const submit = form.querySelector('.submit');
const error = form.querySelector('[role=alert]');

toggle.addEventListener('click', () => {
  const show = password.type === 'password';
  password.type = show ? 'text' : 'password';
  toggle.setAttribute('aria-pressed', String(show));
  toggle.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль');
  toggle.innerHTML = show ? '<i data-lucide="eye-off"></i>' : '<i data-lucide="eye"></i>';
  lucide.createIcons();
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
    error.textContent = data.detail;
  } catch {
    error.textContent = 'Не удалось связаться с сервером. Попробуйте ещё раз.';
  }
  error.hidden = false;
  submit.disabled = false;
});
