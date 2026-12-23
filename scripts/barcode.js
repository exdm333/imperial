// Генератор штрихкодов: <div data-barcode> … </div> (pages/barcode_generator.html)
// Code 128, Code 39, EAN-13, EAN-8, UPC-A и QR (scripts/vendor/qrcode.js).
// Коды рисуются в SVG, скачиваются как PNG / SVG и печатаются. Сохраняются только настройки.
(function () {
  const tool = document.querySelector('[data-barcode]');
  if (!tool) return;

  const KEY = 'imperial-barcode';
  const MAX_CODES = 60;
  const QUIET = 10;      // пустое поле по краям, в модулях (без него сканер не читает код)
  const MODULE_PX = 2;   // ширина модуля на экране и при печати
  const PNG_MODULE_PX = 4;
  const HEIGHTS = { low: 40, normal: 60, high: 90 }; // высота штрихов в модулях

  // ---------- Code 128 ----------
  // Ширины полос и пробелов для значений 0–106 (106 — «стоп»)
  const C128 = (
    '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 ' +
    '221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 ' +
    '221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 ' +
    '212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 ' +
    '231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 ' +
    '231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 ' +
    '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 ' +
    '112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 ' +
    '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 ' +
    '214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 ' +
    '114131 311141 411131 211412 211214 211232 2331112'
  ).split(' ');
  const START_B = 104, START_C = 105, TO_B = 100, TO_C = 99, STOP = 106;

  function code128(text) {
    const bad = [...text].find(ch => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) > 126);
    if (bad) throw new Error(`Символ «${bad}» нельзя закодировать в Code 128 — только цифры, латиница и знаки`);

    const values = [];
    let set = null;
    const use = next => {
      if (set === next) return;
      values.push(set === null ? (next === 'C' ? START_C : START_B) : (next === 'C' ? TO_C : TO_B));
      set = next;
    };
    const digitsFrom = i => {
      let n = 0;
      while (i + n < text.length && text[i + n] >= '0' && text[i + n] <= '9') n++;
      return n;
    };

    // Длинные серии цифр — набором C (две цифры в одном символе), остальное — набором B
    let i = 0;
    while (i < text.length) {
      let run = digitsFrom(i);
      const wantC = run >= 4 || (run >= 2 && (set === 'C' || (i === 0 && run === text.length)));
      if (!wantC) {
        use('B');
        values.push(text.charCodeAt(i) - 32);
        i++;
        continue;
      }
      if (run % 2 && set !== 'C') {
        use('B');
        values.push(text.charCodeAt(i) - 32);
        i++;
        run--;
      }
      use('C');
      for (; run >= 2; run -= 2, i += 2) values.push(Number(text.slice(i, i + 2)));
    }

    const check = values.reduce((sum, v, k) => sum + v * (k || 1), 0) % 103;
    values.push(check, STOP);

    // Полосы чередуются с пробелами, начиная с полосы
    const bars = [];
    let x = QUIET;
    values.forEach(v => {
      [...C128[v]].forEach((w, k) => {
        if (k % 2 === 0) bars.push([x, Number(w)]);
        x += Number(w);
      });
    });
    return { bars, width: x + QUIET, text, guards: [] };
  }

  // ---------- EAN-13 ----------
  const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  const EAN_R = EAN_L.map(p => p.replace(/./g, b => (b === '1' ? '0' : '1')));
  const EAN_G = EAN_R.map(p => [...p].reverse().join(''));
  const EAN_PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

  function binaryBars(text, pattern, guard = () => false) {
    const bars = [], guards = [];
    for (let k = 0; k < pattern.length; k++) {
      if (pattern[k] === '1') (guard(k) ? guards : bars).push([QUIET + k, 1]);
    }
    return { text, bars, guards, width: pattern.length + QUIET * 2 };
  }

  // Контрольная цифра GTIN: от правого края тела кода чередуем веса 3 и 1.
  function retail(text, size, name) {
    if (!/^\d+$/.test(text) || ![size - 1, size].includes(text.length)) {
      throw new Error(`${name} — введите ${size - 1} или ${size} цифр`);
    }
    const body = text.slice(0, size - 1);
    const sum = [...body].reverse().reduce((s, d, i) => s + Number(d) * (i % 2 ? 1 : 3), 0);
    const check = (10 - sum % 10) % 10;
    if (text.length === size && Number(text[size - 1]) !== check) {
      throw new Error(`Неверная контрольная цифра: последней должна быть ${check}`);
    }
    const code = body + check;
    const half = size === 8 ? 4 : 6;
    const digits = code.slice(-half * 2);
    const parity = size === 13 ? EAN_PARITY[code[0]] : EAN_PARITY[0];
    let pattern = '101';
    for (let k = 0; k < half; k++) pattern += (parity[k] === 'L' ? EAN_L : EAN_G)[digits[k]];
    const mid = pattern.length;
    pattern += '01010';
    for (let k = half; k < digits.length; k++) pattern += EAN_R[digits[k]];
    pattern += '101';
    const result = binaryBars(code, pattern, k => k < 3 || (k >= mid && k < mid + 5) || k >= pattern.length - 3);
    result.ean = size === 13;
    return result;
  }

  // Code 39: девять элементов, три широких. Звёздочка — только начало и конец.
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%*';
  const wide = [
    0x034,0x121,0x061,0x160,0x031,0x130,0x070,0x025,0x124,0x064,
    0x109,0x049,0x148,0x019,0x118,0x058,0x00d,0x10c,0x04c,0x01c,
    0x103,0x043,0x142,0x013,0x112,0x052,0x007,0x106,0x046,0x016,
    0x181,0x0c1,0x1c0,0x091,0x190,0x0d0,0x085,0x184,0x0c4,
    0x0a8,0x0a2,0x08a,0x02a,0x094,
  ];
  function code39(text) {
    if (/[^0-9A-Z. $/+%\-]/.test(text)) throw new Error('Code 39 — заглавные A–Z, цифры, пробел и знаки - . $ / + %');
    const pattern = [...'*' + text + '*'].map(ch => {
      const mask = wide[alphabet.indexOf(ch)];
      let bits = '';
      for (let k = 8; k >= 0; k--) bits += (k % 2 ? '0' : '1').repeat(mask & (1 << k) ? 3 : 1);
      return bits;
    }).join('0');
    return binaryBars(text, pattern);
  }

  const FORMATS = {
    code128, code39,
    ean13: text => retail(text, 13, 'EAN-13'),
    ean8: text => retail(text, 8, 'EAN-8'),
    upca: text => retail(text, 12, 'UPC-A'),
  };

  // ---------- SVG ----------
  const escapeXml = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  const path = (list, height) => list.map(([x, w]) => `M${x} 0h${w}v${height}h-${w}z`).join('');

  function qrSvg(text, opts) {
    if (new TextEncoder().encode(text).length > 1024) throw new Error('Сократите содержимое QR до 1024 байт UTF-8.');
    const qr = window.qrcode(0, 'M');
    window.qrcode.stringToBytes = window.qrcode.stringToBytesFuncs['UTF-8'];
    qr.addData(text, 'Byte');
    qr.make();
    const n = qr.getModuleCount();
    const size = n + 8; // белая рамка в четыре модуля с каждой стороны
    const px = size * Math.max(4, Math.ceil(216 / size));
    let d = '';
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (!qr.isDark(y, x)) continue;
        const start = x;
        while (x + 1 < n && qr.isDark(y, x + 1)) x++;
        d += `M${start + 4} ${y + 4}h${x - start + 1}v1H${start + 4}z`;
      }
    }
    const label = [...text].length > 24 ? [...text].slice(0, 23).join('') + '…' : text;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${px} ${px + (opts.label ? 22 : 0)}" width="${px}" height="${px + (opts.label ? 22 : 0)}" role="img" aria-label="QR-код ${escapeXml(text)}">
      <rect width="100%" height="100%" fill="white"/>
      <path d="${d}" transform="scale(${px / size})" shape-rendering="crispEdges" fill="black"/>
      ${opts.label ? `<text x="${px / 2}" y="${px + 14}" text-anchor="middle" fill="black" font-family="monospace" font-size="12">${escapeXml(label)}</text>` : ''}
    </svg>`;
  }

  function svg(code, opts) {
    const h = HEIGHTS[opts.height] || HEIGHTS.normal;
    const font = 9;
    const textH = opts.label ? font + 4 : 0;
    const guardH = code.ean && opts.label ? h + font / 2 + 2 : h;
    const total = QUIET / 2 + Math.max(h + textH, guardH) + QUIET / 2;
    let label = '';
    if (opts.label) {
      const y = QUIET / 2 + h + font + 1;
      const t = (x, s, anchor) => `<text x="${x}" y="${y}" text-anchor="${anchor}">${escapeXml(s)}</text>`;
      label = code.ean
        ? t(QUIET - 2, code.text[0], 'end') + t(QUIET + 24, code.text.slice(1, 7), 'middle') + t(QUIET + 71, code.text.slice(7), 'middle')
        : t(code.width / 2, code.text, 'middle');
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${code.width} ${total}" width="${code.width * MODULE_PX}" height="${total * MODULE_PX}" role="img" aria-label="Штрихкод ${escapeXml(code.text)}">` +
      `<rect width="100%" height="100%" fill="#fff"/>` +
      `<g transform="translate(0 ${QUIET / 2})" fill="#000" shape-rendering="crispEdges">` +
      `<path d="${path(code.bars, h)}"/>${code.guards.length ? `<path d="${path(code.guards, guardH)}"/>` : ''}</g>` +
      (label ? `<g fill="#000" font-family="Consolas, 'Courier New', monospace" font-size="${font}" letter-spacing="${code.ean ? 1.5 : 0.5}">${label}</g>` : '') +
      '</svg>';
  }

  // ---------- Интерфейс ----------
  const input = tool.querySelector('[data-barcode-input]');
  const out = tool.querySelector('[data-barcode-result]');
  const count = tool.querySelector('[data-barcode-count]');
  const printBtn = tool.querySelector('[data-barcode-print]');
  const clearBtn = tool.querySelector('[data-barcode-clear]');
  const hint = tool.querySelector('[data-barcode-hint]');
  input.dataset.slot = 'textarea';
  if (hint) {
    hint.id ||= 'barcode-input-hint';
    input.setAttribute('aria-describedby', hint.id);
  }
  Object.assign(printBtn.dataset, { slot: 'button', variant: 'default', size: 'default' });
  Object.assign(clearBtn.dataset, { slot: 'button', variant: 'outline', size: 'default' });
  tool.querySelectorAll('.barcode-pills').forEach(group => {
    group.dataset.slot = 'toggle-group';
    group.querySelectorAll('label span').forEach(label => {
      Object.assign(label.dataset, { slot: 'toggle', variant: 'outline', size: 'default' });
    });
  });
  const switchInput = tool.querySelector('.barcode-switch input');
  if (switchInput) {
    switchInput.dataset.slot = 'switch';
    switchInput.setAttribute('role', 'switch');
  }
  const HINTS = {
    code128: 'Цифры, латинские буквы и знаки. Например: номер отправления, ячейки или тарника.',
    qr: 'Ссылка или текст на любом языке. До 1024 байт на строку. Длинная подпись сокращается, сам код содержит всю строку.',
    code39: 'Заглавные A–Z, цифры, пробел и знаки - . $ / + %. Звёздочки добавлять не нужно.',
    ean8: '7 или 8 цифр. Последняя цифра рассчитывается или проверяется.',
    upca: '11 или 12 цифр. Последняя цифра рассчитывается или проверяется.',
    ean13: '12 цифр — контрольная цифра допишется сама. Или все 13 — тогда она будет проверена.',
  };
  let codes = [];

  function options() {
    const value = name => (tool.querySelector(`[name="${name}"]:checked`) || {}).value;
    return { format: value('barcode-format') || 'code128', height: value('barcode-height') || 'normal', label: tool.querySelector('[name="barcode-label"]').checked };
  }

  function save() {
    try { accountStorage.setItem(KEY, JSON.stringify(options())); } catch (e) { /* приватный режим */ }
  }

  function restore() {
    let saved = null;
    try { saved = JSON.parse(accountStorage.getItem(KEY)); } catch (e) { /* повреждённые данные */ }
    if (!saved) return;
    [['barcode-format', saved.format], ['barcode-height', saved.height]].forEach(([name, v]) => {
      const radio = tool.querySelector(`[name="${name}"][value="${v}"]`);
      if (radio) radio.checked = true;
    });
    if (typeof saved.label === 'boolean') tool.querySelector('[name="barcode-label"]').checked = saved.label;
  }

  const plural = (n, forms) => forms[n % 10 === 1 && n % 100 !== 11 ? 0 : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 1 : 2];

  let revision = 0;
  // Старый код сразу убираем из выдачи. До готовности нового сохраняем высоту,
  // чтобы при непрерывном вводе не прыгали элементы под генератором.
  function pending() {
    if (out.hasChildNodes()) {
      out.style.minHeight = out.offsetHeight + 'px';
      out.replaceChildren();
    }
    out.setAttribute('aria-busy', 'true');
    printBtn.disabled = true;
  }
  function showResult(html) {
    ImperialUI.motion.swap(out, () => {
      out.style.minHeight = '';
      out.innerHTML = html;
      out.removeAttribute('aria-busy');
    });
  }

  async function render() {
    const current = ++revision;
    const opts = options();
    tool.querySelector('#barcode-height-label').parentElement.hidden = opts.format === 'qr';
    if (hint) hint.textContent = HINTS[opts.format];
    const lines = input.value.split('\n').map(s => s.trim()).filter(Boolean);
    const extra = Math.max(0, lines.length - MAX_CODES);

    const batch = [];
    pending();
    for (const text of lines.slice(0, MAX_CODES)) {
      if (opts.format === 'qr' && batch.length) {
        count.textContent = `Готово ${batch.length}…`;
        await new Promise(resolve => requestAnimationFrame(resolve));
        if (revision !== current) return;
      }
      try {
        if (opts.format === 'qr') {
          batch.push({ text, svg: qrSvg(text, opts) });
          continue;
        }
        if (text.length > 120) throw new Error('Слишком длинная строка. Выберите QR-код.');
        const code = FORMATS[opts.format](text);
        batch.push({ text: code.text, svg: svg(code, opts) });
      } catch (e) {
        batch.push({ text, error: e.message || "Не удалось создать код" });
      }
    }
    codes = batch;

    const ok = codes.filter(c => !c.error).length;
    if (count) count.textContent = lines.length ? `${ok} ${plural(ok, ['код', 'кода', 'кодов'])}` : '';
    if (printBtn) printBtn.disabled = !ok;
    if (clearBtn) clearBtn.disabled = !input.value;

    if (!lines.length) {
      showResult(`<div class="barcode-empty">${window.Imperial ? window.Imperial.icon('barcode') : ''}<p>Результат появится здесь.<br>Несколько кодов — каждый с новой строки.</p></div>`);
      return;
    }

    const esc = s => escapeXml(s);
    showResult(codes.map((c, i) => c.error
      ? `<figure class="barcode-card is-error">
          <div class="barcode-error"><span class="icon icon--alert" aria-hidden="true"></span><div><b>${esc(c.text)}</b><p>${esc(c.error)}</p></div></div>
        </figure>`
      : `<figure class="barcode-card">
          <div class="barcode-paper">${c.svg}</div>
          <figcaption>
            <span class="barcode-value">${esc(c.text)}</span>
            <span class="barcode-actions" data-slot="button-group" data-orientation="horizontal" role="group" aria-label="Скачать код">
              <button class="barcode-btn" data-slot="button" data-variant="outline" data-size="sm" type="button" data-download="png" data-i="${i}" aria-label="Скачать ${esc(c.text)} в PNG"><span class="icon icon--download" aria-hidden="true"></span>PNG</button>
              <button class="barcode-btn" data-slot="button" data-variant="outline" data-size="sm" type="button" data-download="svg" data-i="${i}" aria-label="Скачать ${esc(c.text)} в SVG">SVG</button>
            </span>
          </figcaption>
        </figure>`).join('') +
      (extra ? `<p class="barcode-more muted">Ещё ${extra} — за раз показываю не больше ${MAX_CODES}.</p>` : ''));
  }

  // ---------- Скачивание ----------
  const fileName = (text, ext) => (text.replace(/[^\w.-]+/g, '_').slice(0, 60) || 'barcode') + '.' + ext;

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function toPng(svgText) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml' }));
      img.onload = () => {
        const scale = PNG_MODULE_PX / MODULE_PX;
        const canvas = document.createElement('canvas');
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob(blob => (blob ? resolve(blob) : reject()), 'image/png');
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(); };
      img.src = url;
    });
  }

  out.addEventListener('click', e => {
    const btn = e.target.closest('[data-download]');
    if (!btn) return;
    const code = codes[Number(btn.dataset.i)];
    if (!code || code.error) return;
    if (btn.dataset.download === 'svg') {
      download(new Blob([code.svg], { type: 'image/svg+xml' }), fileName(code.text, 'svg'));
      return;
    }
    btn.disabled = true;
    toPng(code.svg)
      .then(blob => download(blob, fileName(code.text, 'png')))
      .catch(() => window.Imperial.toast(window.Imperial.message('barcodePngError')))
      .finally(() => { btn.disabled = false; });
  });

  // ---------- Управление ----------
  let timer = null;
  input.addEventListener('input', () => {
    revision++;
    pending();
    count.textContent = '';
    clearTimeout(timer);
    timer = setTimeout(() => { render(); save(); }, 120);
  });
  tool.addEventListener('change', e => {
    if (e.target === input) return;
    clearTimeout(timer);
    render();
    save();
  });
  if (printBtn) printBtn.addEventListener('click', () => window.print());
  if (clearBtn) clearBtn.addEventListener('click', () => {
    clearTimeout(timer);
    input.value = '';
    render();
    save();
    input.focus();
  });

  restore();
  render();
})();
