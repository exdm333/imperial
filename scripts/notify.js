// Уведомления в стиле сайта — вместо стандартных окон браузера.
//
//   Imperial.toast({ title, text, type, icon, duration, action, href, onAction, id })
//       Всплывающее уведомление внизу экрана. Закрывается само (duration, мс; 0 — только вручную),
//       крестиком или смахиванием. Пока на нём курсор или палец — таймер стоит.
//       type: 'info' | 'success' | 'warning' | 'danger' | 'lock' — цвет и значок; icon — свой значок из styles/icons.css
//       action: 'Подпись кнопки' + href (ссылка) или onAction (функция)
//       id: уведомление с тем же id заменяет прежнее, а не встаёт в очередь
//   Imperial.confirm({ title, text, confirm, cancel, type, icon })  → Promise: true — «да», false — «отмена»
//   Imperial.alert({ title, text, button, type, icon })              → Promise, когда нажали «Понятно»
//   Imperial.confetti()  — залп конфетти (тест сдан, обучение пройдено)
//   Imperial.message('lessonDone', { next: '…' })
//       Готовое уведомление из SITE.messages (scripts/site-data.js) с подстановкой {next}.
//       Например: Imperial.toast(Imperial.message('progressReset'))
//
// Объявления из SITE.announcements показываются при входе на сайт, пока сотрудник их не закроет.
(function () {
  const I = window.Imperial;
  if (!I) return;

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const ICONS = { info: 'lightbulb', success: 'check', warning: 'alert', danger: 'x-circle', lock: 'lock' };
  const MAX_TOASTS = 3;
  const SEEN_KEY = 'imperial-announcements';

  const esc = s => I.escapeHtml(s == null ? '' : s);
  const typeOf = t => (ICONS[t] ? t : 'info');

  // ---------- Готовые тексты ----------
  function message(key, vars) {
    const source = (I.site.messages || {})[key];
    if (!source) return { title: key };
    const fill = s => (typeof s === 'string' ? s.replace(/\{(\w+)\}/g, (m, name) => (vars && vars[name] != null ? vars[name] : '')) : s);
    const out = {};
    Object.keys(source).forEach(k => { out[k] = fill(source[k]); });
    return out;
  }

  // ---------- Всплывающие уведомления ----------
  const stack = document.createElement('div');
  stack.className = 'toasts';
  stack.setAttribute('aria-live', 'polite');
  document.body.appendChild(stack);

  // Соседи плавно съезжают на новое место, когда уведомление появилось или ушло (FLIP: только transform)
  function flip(change) {
    const items = [...stack.children];
    const before = new Map(items.map(w => [w, w.getBoundingClientRect().top]));
    change();
    if (reduceMotion.matches) return;
    items.forEach(w => {
      if (!w.isConnected) return;
      const dy = before.get(w) - w.getBoundingClientRect().top;
      if (Math.abs(dy) > 1) w.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.22, .61, .36, 1)' });
    });
  }

  function toast(opts) {
    const o = Object.assign({ duration: 5000 }, opts);
    const type = typeOf(o.type);

    if (o.id) {
      const same = stack.querySelector(`[data-toast-id="${CSS.escape(o.id)}"]`);
      if (same) same._close({ silent: true, instant: true });
    }

    const wrap = document.createElement('div');
    wrap.className = 'toast-wrap';
    if (o.id) wrap.dataset.toastId = o.id;
    const actionHtml = o.action
      ? (o.href ? `<a class="btn btn--gold toast-action" href="${esc(o.href)}">${esc(o.action)}</a>`
                : `<button class="btn btn--gold toast-action" type="button">${esc(o.action)}</button>`)
      : '';
    wrap.innerHTML = `
      <div class="toast toast--${type}" role="${type === 'danger' || type === 'warning' ? 'alert' : 'status'}">
        <span class="toast-icon" aria-hidden="true">${I.icon(o.icon || ICONS[type])}</span>
        <div class="toast-body">
          ${o.title ? `<b class="toast-title">${esc(o.title)}</b>` : ''}
          ${o.text ? `<p class="toast-text">${esc(o.text)}</p>` : ''}
        </div>
        ${actionHtml}
        <button class="toast-close" type="button" aria-label="Закрыть уведомление">${I.icon('x')}</button>
        ${o.duration ? '<span class="toast-timer" aria-hidden="true"></span>' : ''}
      </div>`;
    const el = wrap.firstElementChild;
    flip(() => stack.appendChild(wrap));

    // Лишние — самые старые — уходят (объявление при этом не считается прочитанным)
    const all = stack.querySelectorAll('.toast-wrap:not(.is-leaving)');
    if (all.length > MAX_TOASTS) all[0]._close({ silent: true });

    let closed = false;
    let timer = null;
    // silent — без onClose (вытеснено другим уведомлением), instant — без анимации
    function close(mode) {
      const { silent, instant } = mode || {};
      if (closed) return;
      closed = true;
      if (timer) timer.cancel();
      if (!silent && typeof o.onClose === 'function') o.onClose();
      if (instant || reduceMotion.matches) return wrap.remove();
      wrap.classList.add('is-leaving');
      setTimeout(() => flip(() => wrap.remove()), 260);
    }
    wrap._close = close;

    el.querySelector('.toast-close').addEventListener('click', () => close());
    const actionEl = el.querySelector('.toast-action');
    if (actionEl) actionEl.addEventListener('click', () => {
      if (typeof o.onAction === 'function') o.onAction();
      close();
    });

    // Таймер — полоска внизу; на паузе, пока уведомление под курсором, в фокусе или под пальцем
    if (o.duration) {
      const bar = el.querySelector('.toast-timer');
      timer = bar.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: o.duration, fill: 'forwards' });
      timer.onfinish = () => close();
      const pause = () => timer.playState === 'running' && timer.pause();
      const play = () => !closed && timer.playState === 'paused' && !el.matches(':hover, :focus-within') && timer.play();
      el.addEventListener('pointerenter', pause);
      el.addEventListener('pointerleave', play);
      el.addEventListener('focusin', pause);
      el.addEventListener('focusout', () => setTimeout(play, 0));
    }

    // Смахнуть в сторону (телефон)
    let startX = null, dx = 0;
    el.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' || e.target.closest('a, button')) return;
      startX = e.clientX;
      dx = 0;
      el.setPointerCapture(e.pointerId);
      el.classList.add('is-dragging');
    });
    el.addEventListener('pointermove', e => {
      if (startX === null) return;
      dx = e.clientX - startX;
      el.style.transform = `translateX(${dx}px)`;
      el.style.opacity = String(Math.max(0, 1 - Math.abs(dx) / 220));
    });
    const release = () => {
      if (startX === null) return;
      startX = null;
      el.classList.remove('is-dragging');
      if (Math.abs(dx) > 90) {
        el.style.transform = `translateX(${dx > 0 ? 120 : -120}%)`;
        el.style.opacity = '0';
        close();
      } else {
        el.style.transform = '';
        el.style.opacity = '';
      }
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);

    return { close: () => close(), element: el };
  }

  // ---------- Окна подтверждения ----------
  let queue = Promise.resolve();

  function dialog(o, withCancel) {
    const run = () => new Promise(resolve => {
      const type = typeOf(o.type);
      const opener = document.activeElement;
      const backdrop = document.createElement('div');
      backdrop.className = 'dialog-backdrop';
      backdrop.innerHTML = `
        <div class="dialog dialog--${type}" role="${withCancel ? 'alertdialog' : 'dialog'}" aria-modal="true" aria-labelledby="dialog-title" aria-describedby="dialog-text">
          <span class="dialog-icon" aria-hidden="true">${I.icon(o.icon || ICONS[type])}</span>
          <h2 class="dialog-title" id="dialog-title">${esc(o.title)}</h2>
          ${o.text ? `<p class="dialog-text" id="dialog-text">${esc(o.text)}</p>` : ''}
          <div class="dialog-actions">
            ${withCancel ? `<button class="btn btn--ghost" type="button" data-answer="no">${esc(o.cancel || 'Отмена')}</button>` : ''}
            <button class="btn ${type === 'danger' ? 'btn--danger' : 'btn--gold'}" type="button" data-answer="yes">${esc(withCancel ? o.confirm || 'Да' : o.button || 'Понятно')}</button>
          </div>
        </div>`;
      document.body.appendChild(backdrop);
      const box = backdrop.querySelector('.dialog');
      const buttons = [...box.querySelectorAll('button')];
      const prevOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = 'hidden';
      requestAnimationFrame(() => backdrop.classList.add('is-open'));
      // Опасное действие — по умолчанию фокус на «Отмена», чтобы случайный Enter ничего не удалил
      (type === 'danger' && withCancel ? buttons[0] : buttons[buttons.length - 1]).focus();

      function finish(answer) {
        document.removeEventListener('keydown', onKey, true);
        backdrop.classList.remove('is-open');
        document.documentElement.style.overflow = prevOverflow;
        setTimeout(() => backdrop.remove(), reduceMotion.matches ? 0 : 300);
        if (opener && opener.focus) opener.focus();
        resolve(answer);
      }
      function onKey(e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finish(!withCancel);
        } else if (e.key === 'Tab') {
          // Фокус не уходит со страницы за затемнением
          const i = buttons.indexOf(document.activeElement);
          e.preventDefault();
          buttons[(i + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
        }
      }
      document.addEventListener('keydown', onKey, true);
      backdrop.addEventListener('click', e => {
        const btn = e.target.closest('[data-answer]');
        if (btn) finish(btn.dataset.answer === 'yes');
        else if (e.target === backdrop) finish(!withCancel);
      });
    });
    // По одному: второе окно ждёт, пока закроют первое
    const result = queue.then(run);
    queue = result.catch(() => {});
    return result;
  }

  const confirmDialog = o => dialog(o || {}, true);
  const alertDialog = o => dialog(o || {}, false).then(() => undefined);

  // ---------- Конфетти: Imperial.confetti() — тест сдан, обучение пройдено ----------
  // Один canvas поверх страницы на две секунды: два залпа из нижних углов
  function confetti() {
    if (reduceMotion.matches) return;
    const canvas = document.createElement('canvas');
    canvas.className = 'confetti';
    canvas.setAttribute('aria-hidden', 'true');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth, h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    document.body.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const colors = ['#D4A83A', '#F2CB5B', '#5FBF8A', '#ECECEC', '#E0B54A', '#EE7A5F'];
    const power = Math.min(h / 42, 22);
    const parts = Array.from({ length: 150 }, (_, i) => {
      const side = i % 2 ? 1 : -1; // из левого угла летят вправо, из правого — влево
      const spread = 0.12 + Math.random() * 0.45; // отклонение от вертикали, рад
      const speed = power * (0.6 + Math.random() * 0.55);
      return {
        x: side < 0 ? 0 : w, y: h,
        vx: -side * Math.sin(spread) * speed, vy: -Math.cos(spread) * speed,
        r: Math.random() * 6.3, vr: (Math.random() - 0.5) * 0.35,
        sw: 6 + Math.random() * 6, sh: 3 + Math.random() * 4,
        color: colors[i % colors.length],
      };
    });

    const DURATION = 2200;
    const start = performance.now();
    let last = start;
    function frame(now) {
      const k = Math.min((now - last) / 16.7, 3); // одинаковая скорость при 60 и 120 Гц
      last = now;
      const t = (now - start) / DURATION;
      ctx.clearRect(0, 0, w, h);
      ctx.globalAlpha = t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3);
      parts.forEach(p => {
        p.vy += 0.38 * k;
        p.vx *= Math.pow(0.985, k);
        p.vy *= Math.pow(0.985, k);
        p.x += p.vx * k;
        p.y += p.vy * k;
        p.r += p.vr * k;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.sw / 2, -p.sh / 2, p.sw, p.sh * Math.abs(Math.cos(p.r * 1.7)) + 1);
        ctx.restore();
      });
      if (t < 1) requestAnimationFrame(frame);
      else canvas.remove();
    }
    requestAnimationFrame(frame);
  }

  Object.assign(I, { toast, confirm: confirmDialog, alert: alertDialog, message, confetti });

  // ---------- Объявления ----------
  function seen() {
    try { return JSON.parse(accountStorage.getItem(SEEN_KEY)) || []; } catch (e) { return []; }
  }
  function markSeen(id) {
    const list = seen();
    if (list.includes(id)) return;
    list.push(id);
    try { accountStorage.setItem(SEEN_KEY, JSON.stringify(list)); } catch (e) { /* приватный режим — покажется снова */ }
  }

  const today = new Date().toISOString().slice(0, 10);
  const isHome = !I.currentSlug;
  const announcements = (I.site.announcements || []).filter(a =>
    a && a.id && !seen().includes(a.id) &&
    (!a.until || today <= a.until) &&
    (a.pages !== 'home' || isHome));

  if (announcements.length) {
    setTimeout(() => announcements.forEach((a, k) => setTimeout(() => {
      toast({
        id: 'announcement-' + a.id,
        title: a.title, text: a.text, type: a.type || 'info', icon: a.icon || 'bell',
        duration: 0,
        action: a.link && a.link.label, href: a.link && I.root + a.link.href,
        onClose: () => markSeen(a.id),
        onAction: () => markSeen(a.id),
      });
    }, k * 400)), 1200);
  }
})();
