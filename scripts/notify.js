// Course messages and announcements use the same controls as the admin panel.
(function () {
  const I = window.Imperial;
  if (!I) return;

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const SEEN_KEY = 'imperial-announcements';
  const toast = options => ImperialUI.notify(options);

  // ---------- Готовые тексты ----------
  function message(key, vars) {
    const source = (I.site.messages || {})[key];
    if (!source) return { title: key };
    const fill = s => (typeof s === 'string' ? s.replace(/\{(\w+)\}/g, (m, name) => (vars && vars[name] != null ? vars[name] : '')) : s);
    const out = {};
    Object.keys(source).forEach(k => { out[k] = fill(source[k]); });
    return out;
  }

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

  Object.assign(I, {
    toast, message, confetti,
    confirm: options => ImperialUI.confirm(options),
    alert: options => ImperialUI.alertDialog(options),
  });

  // ---------- Объявления ----------
  function seen() {
    try {
      const ids = JSON.parse(accountStorage.getItem(SEEN_KEY));
      return Array.isArray(ids) ? ids : [];
    } catch { return []; }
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
      });
    }, k * 400)), 1200);
  }
})();
