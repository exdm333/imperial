// Генератор штрихкодов: <div data-barcode> … </div> (pages/barcode_generator.html)
// Форматы: Code 128 (цифры, латиница, знаки — номера отправлений, ячеек, тарников)
//          и EAN-13 (товарный код: 12 цифр — контрольная допишется сама, или все 13).
// Коды рисуются в SVG, скачиваются как PNG / SVG и печатаются. Ввод сохраняется в браузере.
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

  const eanCheck = digits => (10 - [...digits].reduce((sum, d, k) => sum + Number(d) * (k % 2 ? 3 : 1), 0) % 10) % 10;

  function ean13(text) {
    if (!/^\d{12,13}$/.test(text)) throw new Error('EAN-13 — это 12 или 13 цифр');
    const check = eanCheck(text.slice(0, 12));
    if (text.length === 13 && Number(text[12]) !== check) {
      throw new Error(`Неверная контрольная цифра: последней должна быть ${check}`);
    }
    const code = text.slice(0, 12) + check;
    const parity = EAN_PARITY[code[0]];

    let pattern = '101';
    for (let k = 1; k <= 6; k++) pattern += (parity[k - 1] === 'L' ? EAN_L : EAN_G)[code[k]];
    pattern += '01010';
    for (let k = 7; k <= 12; k++) pattern += EAN_R[code[k]];
    pattern += '101';

    // Охранные полосы (по краям и в центре) — длиннее остальных
    const guard = k => k < 3 || (k >= 45 && k < 50) || k >= 92;
    const bars = [];
    const guards = [];
    [...pattern].forEach((b, k) => {
      if (b === '1') (guard(k) ? guards : bars).push([QUIET + k, 1]);
    });
    return { bars, guards, width: pattern.length + QUIET * 2, text: code, ean: true };
  }

  const FORMATS = { code128, ean13 };

  // ---------- SVG ----------
  const escapeXml = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  const path = (list, height) => list.map(([x, w]) => `M${x} 0h${w}v${height}h-${w}z`).join('');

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
  const HINTS = {
    code128: 'Цифры, латинские буквы и знаки. Например: номер отправления, ячейки или тарника.',
    ean13: '12 цифр — контрольная цифра допишется сама. Или все 13 — тогда она будет проверена.',
  };
  let codes = [];

  function options() {
    const value = name => (tool.querySelector(`[name="${name}"]:checked`) || {}).value;
    return { format: value('barcode-format') || 'code128', height: value('barcode-height') || 'normal', label: tool.querySelector('[name="barcode-label"]').checked };
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(Object.assign({ text: input.value }, options()))); } catch (e) { /* приватный режим */ }
  }

  function restore() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* повреждённые данные */ }
    if (!saved) return;
    if (typeof saved.text === 'string') input.value = saved.text;
    [['barcode-format', saved.format], ['barcode-height', saved.height]].forEach(([name, v]) => {
      const radio = tool.querySelector(`[name="${name}"][value="${v}"]`);
      if (radio) radio.checked = true;
    });
    if (typeof saved.label === 'boolean') tool.querySelector('[name="barcode-label"]').checked = saved.label;
  }

  const plural = (n, forms) => forms[n % 10 === 1 && n % 100 !== 11 ? 0 : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 1 : 2];

  function render() {
    const opts = options();
    if (hint) hint.textContent = HINTS[opts.format];
    const lines = input.value.split('\n').map(s => s.trim()).filter(Boolean);
    const extra = Math.max(0, lines.length - MAX_CODES);

    codes = lines.slice(0, MAX_CODES).map(text => {
      try {
        const code = FORMATS[opts.format](text);
        return { text: code.text, svg: svg(code, opts) };
      } catch (e) {
        return { text, error: e.message };
      }
    });

    const ok = codes.filter(c => !c.error).length;
    if (count) count.textContent = lines.length ? `${ok} ${plural(ok, ['штрихкод', 'штрихкода', 'штрихкодов'])}` : '';
    if (printBtn) printBtn.disabled = !ok;
    if (clearBtn) clearBtn.disabled = !input.value;

    if (!lines.length) {
      out.innerHTML = `<div class="barcode-empty">${window.Imperial ? window.Imperial.icon('barcode') : ''}<p>Введите код слева — штрихкод появится здесь.<br>Несколько кодов — каждый с новой строки.</p></div>`;
      return;
    }

    const esc = s => escapeXml(s);
    out.innerHTML = codes.map((c, i) => c.error
      ? `<figure class="barcode-card is-error" style="--k:${i}">
          <div class="barcode-error"><span class="icon icon--alert" aria-hidden="true"></span><div><b>${esc(c.text)}</b><p>${esc(c.error)}</p></div></div>
        </figure>`
      : `<figure class="barcode-card" style="--k:${i}">
          <div class="barcode-paper">${c.svg}</div>
          <figcaption>
            <span class="barcode-value">${esc(c.text)}</span>
            <span class="barcode-actions">
              <button class="barcode-btn" type="button" data-download="png" data-i="${i}" aria-label="Скачать ${esc(c.text)} в PNG"><span class="icon icon--download" aria-hidden="true"></span>PNG</button>
              <button class="barcode-btn" type="button" data-download="svg" data-i="${i}" aria-label="Скачать ${esc(c.text)} в SVG">SVG</button>
            </span>
          </figcaption>
        </figure>`).join('') +
      (extra ? `<p class="barcode-more muted">Ещё ${extra} — за раз показываю не больше ${MAX_CODES}.</p>` : '');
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
      .catch(() => alert('Не получилось сохранить PNG. Попробуйте SVG.'))
      .finally(() => { btn.disabled = false; });
  });

  // ---------- Управление ----------
  let timer = null;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { render(); save(); }, 120);
  });
  tool.addEventListener('change', e => {
    if (e.target === input) return;
    render();
    save();
  });
  if (printBtn) printBtn.addEventListener('click', () => window.print());
  if (clearBtn) clearBtn.addEventListener('click', () => {
    input.value = '';
    render();
    save();
    input.focus();
  });

  restore();
  render();
})();
