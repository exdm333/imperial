// Shared Alert and Alert Dialog. All message copy is plain text, including CMS content.
(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const icons = {
    info: 'info', success: 'circle-check', warning: 'triangle-alert', danger: 'circle-alert', lock: 'lock',
  };

  const {slot} = window.ImperialUI;
  // Only delay DOM cleanup. Native close(), focus and the user's answer take
  // effect immediately, even when animations are disabled or interrupted.
  function afterExit(element, cleanup) {
    const exit = element.getAnimations().find(animation => animation.transitionProperty === 'display');
    if (exit) exit.finished.then(cleanup, cleanup);
    else cleanup();
  }

  const accountDialog = document.getElementById('account-dialog');
  accountDialog?.addEventListener('close', () => {
    if (accountDialog.open) return;
    const content = accountDialog.firstChild;
    afterExit(accountDialog, () => {
      if (!accountDialog.open && accountDialog.firstChild === content) accountDialog.replaceChildren();
    });
  });

  function symbol({type, icon}) {
    // Older course messages use the names of the Lucide masks in styles/icons.css.
    if (icon && /^[a-z0-9-]+$/.test(icon) &&
        getComputedStyle(document.documentElement).getPropertyValue('--i-' + icon)) {
      const mask = document.createElement('span');
      mask.className = 'icon icon--' + icon;
      mask.setAttribute('aria-hidden', 'true');
      return mask;
    }
    return lucide.icon(icon || icons[type] || icons.info);
  }

  function button(variant, size, text, href) {
    const node = slot(href ? 'a' : 'button', 'button', text);
    if (href) node.href = href;
    else node.type = 'button';
    node.dataset.variant = variant;
    node.dataset.size = size;
    return node;
  }

  function alert(element, options = {}) {
    const {type, title, text} = options;
    element.replaceChildren();
    element.hidden = !title && !text;
    element.dataset.slot = 'alert';
    element.dataset.variant = type === 'danger' ? 'destructive' : 'default';
    element.dataset.tone = type || 'info';
    element.setAttribute('role', 'alert');
    if (!element.hidden) {
      element.append(symbol(options));
      if (title) element.append(slot('div', 'alert-title', title));
      if (text) element.append(slot('div', 'alert-description', text));
    }
    return element;
  }

  // Only one modal can require an answer at a time. Native dialogs keep the
  // background inert and handle keyboard focus, including when nested in a form.
  let queue = Promise.resolve();
  let serial = 0;
  function dialog(options, withCancel) {
    const result = queue.then(() => new Promise(resolve => {
      const {title, text, type, confirm, cancel, button: label, size} = options;
      const opener = document.activeElement;
      const box = slot('dialog', 'alert-dialog-content');
      box.dataset.size = size === 'sm' ? 'sm' : 'default';
      box.dataset.tone = type || 'info';
      box.setAttribute('role', 'alertdialog');
      box.setAttribute('aria-modal', 'true');
      const header = slot('div', 'alert-dialog-header');
      const media = slot('div', 'alert-dialog-media');
      media.append(symbol(options));
      const heading = slot('h2', 'alert-dialog-title', title || 'Подтверждение');
      heading.id = 'imperial-alert-title-' + ++serial;
      box.setAttribute('aria-labelledby', heading.id);
      header.append(media, heading);
      if (text) {
        const description = slot('p', 'alert-dialog-description', text);
        description.id = 'imperial-alert-description-' + serial;
        box.setAttribute('aria-describedby', description.id);
        header.append(description);
      }

      const footer = slot('div', 'alert-dialog-footer');
      if (withCancel) {
        const no = button('outline', 'default');
        no.append(slot('span', 'alert-dialog-cancel', cancel || 'Отмена'));
        no.autofocus = true;
        no.onclick = () => box.close('cancel');
        footer.append(no);
      }
      const yes = button(type === 'danger' ? 'destructive' : 'default', 'default');
      yes.append(slot('span', 'alert-dialog-action', withCancel ? confirm || 'Да' : label || 'Понятно'));
      yes.onclick = () => box.close('confirm');
      footer.append(yes);
      box.append(header, footer);
      // Do not trigger keyboard shortcuts on the page behind the dialog.
      box.onkeydown = event => event.stopPropagation();
      box.onclose = () => {
        box.inert = true;
        box.setAttribute('aria-hidden', 'true');
        afterExit(box, () => box.remove());
        if (opener?.isConnected) opener.focus({preventScroll: true});
        resolve(box.returnValue === 'confirm');
      };
      document.body.append(box);
      box.showModal();
    }));
    queue = result.catch(() => {});
    return result;
  }

  // Countdown and swipe share pointer handling. A touch should not leave a
  // simulated :hover state that prevents the countdown resuming on phones.
  function dismissal(element, duration, close) {
    let timer;
    let hovering = false;
    let drag;
    function resume() {
      if (!hovering && !drag && !element.matches(':focus-within') && timer?.playState === 'paused') {
        timer.play();
      }
    }
    if (duration > 0) {
      const bar = slot('span', 'alert-timer');
      bar.setAttribute('aria-hidden', 'true');
      element.append(bar);
      const frames = reduced.matches ? [{}, {}] : [{transform:'scaleX(1)'}, {transform:'scaleX(0)'}];
      timer = bar.animate(frames, {duration, fill: 'forwards'});
      timer.onfinish = close;
      element.onpointerenter = event => {
        hovering = event.pointerType === 'mouse';
        timer.pause();
      };
      element.onpointerleave = () => { hovering = false; resume(); };
      element.addEventListener('focusin', () => timer.pause());
      element.addEventListener('focusout', () => queueMicrotask(resume));
    }
    element.onpointerdown = event => {
      if (!event.isPrimary || event.pointerType === 'mouse' || event.target.closest('a,button')) return;
      drag = {id:event.pointerId, x:event.clientX};
      element.dataset.dragging = '';
      element.setPointerCapture(drag.id);
    };
    element.onpointermove = event => {
      if (drag?.id !== event.pointerId || reduced.matches) return;
      const dx = event.clientX - drag.x;
      element.style.translate = dx + 'px';
      element.style.opacity = Math.max(0, 1 - Math.abs(dx) / 220);
    };
    element.onpointerup = element.onpointercancel = event => {
      if (drag?.id !== event.pointerId) return;
      const dismiss = event.type === 'pointerup' && Math.abs(event.clientX - drag.x) > 90;
      const direction = Math.sign(event.clientX - drag.x);
      drag = null;
      delete element.dataset.dragging;
      element.style.translate = dismiss && !reduced.matches ? direction * 110 + '%' : '';
      element.style.opacity = '';
      if (dismiss) close();
      else resume();
    };
    return timer;
  }

  const stack = slot('div', 'alert-stack');
  stack.setAttribute('role', 'region');
  stack.setAttribute('aria-label', 'Уведомления');
  const visible = new Set();
  function notify(options = {}) {
    const {id, action, href, onAction, onClose, duration = 5000, type} = options;
    if (!stack.isConnected) document.body.append(stack);
    if (id) {
      for (const entry of visible) if (entry.id === id) entry.remove(true);
    }
    // Replacement and eviction must not mark unread course announcements as seen.
    if (visible.size === 3) visible.values().next().value.remove();
    const element = alert(document.createElement('div'), options);
    if (id) element.dataset.toastId = id;
    if (type !== 'danger' && type !== 'warning') element.setAttribute('role', 'status');
    const entry = {id, remove(immediate = false) {
      timer?.cancel();
      visible.delete(entry);
      if (immediate) return element.remove();
      element.inert = true;
      element.hidden = true;
      delete element.dataset.toastId;
      afterExit(element, () => element.remove());
    }};
    function close() {
      if (!visible.has(entry)) return;
      entry.remove();
      onClose?.();
    }
    const controls = slot('div', 'alert-action');
    const dismiss = button('ghost', 'icon-xs');
    dismiss.setAttribute('aria-label', 'Закрыть уведомление');
    dismiss.append(lucide.icon('x'));
    dismiss.onclick = close;
    controls.append(dismiss);
    element.append(controls);
    if (action) {
      const link = button('outline', 'sm', action, href);
      link.onclick = () => { onAction?.(); close(); };
      element.append(link);
    }
    stack.append(element);
    visible.add(entry);
    const timer = dismissal(element, duration, close);
    return {element, close};
  }

  Object.assign(window.ImperialUI, {
    alert, notify,
    confirm: (options = {}) => dialog(options, true),
    alertDialog: (options = {}) => dialog(options, false).then(() => undefined),
  });
})();
