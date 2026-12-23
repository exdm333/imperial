// Тесты. Примеры всех типов — в pages/basics-test.html, auth-test.html и lost-test.html.
//   <div class="quiz">                                — порог SITE.passPercent, data-pass задаёт исключение
//     <div class="quiz-q" data-type="…" data-answer="…"> … <p class="quiz-explain">Пояснение</p></div>
//     <div class="quiz-actions"><button class="btn btn--gold quiz-submit">Проверить</button></div>
//   </div>
// Типы вопросов (data-type):
//   без типа — один вариант: <label class="quiz-option"><input> …</label>, data-answer="2" (номер с 1)
//   multi     — несколько вариантов: те же .quiz-option, data-answer="1,3,4"
//   order     — по порядку: <ol class="quiz-order"><li data-pos="2">…</li></ol>, пункты в HTML — вперемешку
//   tf        — верно / неверно: <div class="quiz-tf" data-answer="true">Утверждение</div> …
//   input     — вписать ответ: <input class="quiz-input">, data-answer="8:50|08:50" (варианты через |)
//               data-format="time"   — время: двоеточие ставится само, «08:50» и «8:50» считаются одним ответом
//               data-format="number" — только цифры, data-format="text" — только буквы
//               data-max="5"         — максимум символов в поле
// Мини-игры:
//   game      — data-game="shelf|audit|service|access|incident" (см. scripts/games.js)
//   match     — соединить пары: <ul class="quiz-match"><li><span>Слева</span><span>Справа</span></li> …</ul>
//               пары пишутся правильными, правая колонка перемешивается сама
//   sort      — разложить по группам: <div class="quiz-sort">
//                 <div class="quiz-bin" data-bin="1">Группа</div> …
//                 <span class="quiz-chip" data-bin="1">Карточка</span> …</div>
//   fill      — вставить пропущенные слова: <p class="quiz-fill">Текст <span class="quiz-gap">ответ</span> текст</p>
//               data-extra="лишнее|слово" — слова-ловушки в банке
//   swipe     — смахнуть карточки: <div class="quiz-card" data-answer="true">Утверждение</div> …
//               data-labels="Миф|Правда" — подписи для «влево» (false) и «вправо» (true)
//   range     — ползунок: data-min="1" data-max="10" data-step="1" data-answer="6" (или диапазон "5-7")
//               data-unit="цифра|цифры|цифр" — подпись к числу (одна форма или три через |)
//   pick      — найти ошибки в тексте: <p class="quiz-pick"><span>фрагмент</span> <span data-wrong>ошибка</span></p>
//               нажимать можно только на <span>, ошибочные отмечены data-wrong
(function () {
  const I = window.Imperial;
  const quizzes = document.querySelectorAll('.quiz');
  if (!quizzes.length) return;

  const slug = I && I.currentSlug;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const EASE = 'cubic-bezier(.2, .7, .25, 1)';
  const scrollToCenter = el => el.scrollIntoView({ behavior: reduceMotion.matches ? 'instant' : 'smooth', block: 'center' });
  const SPRING = 'cubic-bezier(.25, 1.1, .45, 1)';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const locked = el => el.closest('.quiz').classList.contains('is-checked');
  const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

  // 1 цифра, 2 цифры, 5 цифр
  function plural(n, forms) {
    if (forms.length < 3) return forms[0] || '';
    const a = Math.abs(n) % 10, b = Math.abs(n) % 100;
    return forms[a === 1 && b !== 11 ? 0 : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 1 : 2];
  }

  // Только для головоломок: не показывать готовое решение.
  function shuffled(list) {
    const a = I.shuffle(list);
    if (a.length > 1 && a.every((x, i) => x === list[i])) a.push(a.shift());
    return a;
  }

  // Для проверки на сервере сохраняем номера вариантов и шагов до перемешивания.
  const optionIndex = new WeakMap();
  const originalNumber = item => String(optionIndex.get(item) + 1);
  const chosenOptions = q => [...q.querySelectorAll('.quiz-option')]
    .filter(opt => opt.querySelector('input').checked).map(originalNumber);
  function mixOptions(q) {
    const options = [...q.querySelectorAll('.quiz-option')];
    if (!options.length) return;
    const tail = options[options.length - 1].nextSibling;
    options.forEach((opt, i) => {
      if (!optionIndex.has(opt)) optionIndex.set(opt, i);
    });
    const parent = options[0].parentNode;
    I.shuffle(options).forEach(opt => parent.insertBefore(opt, tail));
  }

  // FLIP: запоминаем, где элементы были, меняем DOM и плавно доводим их из старого места в новое.
  // Анимируется только transform, поэтому перестановки не дёргают страницу
  function flip(elements, mutate) {
    const before = elements.map(el => el.getBoundingClientRect());
    elements.forEach(el => el.getAnimations().forEach(a => a.cancel()));
    mutate();
    if (reduceMotion.matches) return;
    elements.forEach((el, i) => {
      const now = el.getBoundingClientRect();
      const dx = before[i].left - now.left;
      const dy = before[i].top - now.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      el.animate({ transform: [`translate(${dx}px, ${dy}px)`, 'none'] }, { duration: 260, easing: EASE });
    });
  }

  // Перетаскивание пальцем или мышью. Пока сдвиг меньше порога — это обычное нажатие (click).
  //   mouseOnly — на сенсорных экранах не перетаскивать (элемент занимает всю ширину и мешал бы листать)
  function draggable(el, { start, move, drop, mouseOnly }) {
    el.addEventListener('pointerdown', e => {
      if (e.button > 0 || el.disabled || locked(el)) return;
      if (mouseOnly && e.pointerType === 'touch') return;
      const x0 = e.clientX, y0 = e.clientY;
      let active = false;

      const onMove = ev => {
        const dx = ev.clientX - x0, dy = ev.clientY - y0;
        if (!active) {
          if (Math.hypot(dx, dy) < 6) return;
          active = true;
          if (start) start(ev);
        }
        ev.preventDefault();
        move(ev, dx, dy);
      };
      const onUp = ev => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (!active) return;
        // Отпускание после перетаскивания не должно считаться нажатием
        const swallow = c => { c.stopImmediatePropagation(); c.preventDefault(); };
        el.addEventListener('click', swallow, true);
        setTimeout(() => el.removeEventListener('click', swallow, true));
        if (ev.isTrusted && ev.type !== 'pointercancel') {
          el.dispatchEvent(new CustomEvent('imperial:quiz-drop', {bubbles:true}));
        }
        drop(ev, ev.type === 'pointercancel', ev.clientX - x0);
      };
      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  }

  // Элемент под пальцем, подходящий под selector, — без учёта того, что тащим
  function targetAt(q, x, y, selector, skip) {
    for (const el of document.elementsFromPoint(x, y)) {
      if (skip && skip.contains(el)) continue;
      const found = el.closest(selector);
      if (found && q.contains(found)) return found;
    }
    return null;
  }

  // Плавно раскрывает пояснения; возвращает Promise окончания
  function expand(elements) {
    if (reduceMotion.matches || !elements.length) return Promise.resolve();
    return Promise.all(elements.map(el => {
      const cs = getComputedStyle(el);
      const anim = el.animate({
        height: ['0px', el.offsetHeight + 'px'],
        marginTop: ['0px', cs.marginTop],
        paddingTop: ['0px', cs.paddingTop],
        paddingBottom: ['0px', cs.paddingBottom],
        opacity: [0, 1],
      }, { duration: 280, easing: EASE });
      el.style.overflow = 'hidden';
      return anim.finished.catch(() => {}).then(() => { el.style.overflow = ''; });
    }));
  }

  function mark(el, ok) {
    el.classList.toggle('is-correct', ok);
    el.classList.toggle('is-wrong', !ok);
  }

  function unmark(root) {
    root.querySelectorAll('.is-correct, .is-wrong').forEach(el => el.classList.remove('is-correct', 'is-wrong'));
  }

  // Варианты ответа: зелёным — все правильные (и пропущенные), красным — ошибочно выбранные
  function gradeOptions(q, answers) {
    let ok = true;
    q.querySelectorAll('.quiz-option').forEach(opt => {
      const input = opt.querySelector('input');
      const right = answers.includes(optionIndex.get(opt));
      opt.classList.toggle('is-correct', right);
      opt.classList.toggle('is-wrong', input.checked && !right);
      if (input.checked !== right) ok = false;
      input.disabled = true;
    });
    return ok;
  }

  function resetInputs(q) {
    unmark(q);
    q.querySelectorAll('input').forEach(input => {
      input.checked = false;
      input.disabled = false;
    });
  }

  const numbers = str => String(str).split(',').map(n => parseInt(n, 10) - 1);
  const normalize = str => String(str).trim().toLowerCase().replace(/\s+/g, '').replace(/[.,-]/g, ':');

  // Форматы поля «вписать ответ»: clean — чистит ввод, key — приводит ответ к виду для сравнения
  const FORMATS = {
    time: {
      max: 5,
      mode: 'numeric',
      clean(value, deleting) {
        const short = value.match(/^(\d):(\d{0,2})/); // «8:50» — час одной цифрой
        if (short) return `${short[1]}:${short[2]}`;
        const digits = value.replace(/\D/g, '').slice(0, 4);
        if (digits.length >= 2 && Number(digits.slice(0, 2)) > 23) {
          return digits[0] + ':' + digits.slice(1, 3);
        }
        // При стирании не возвращаем двоеточие — иначе «08:» не удалить
        return digits.length > 2 || (digits.length === 2 && !deleting) ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;
      },
      key: value => value.replace(/\D/g, '').replace(/^0+(?=\d)/, ''),
    },
    number: {
      mode: 'numeric',
      clean: value => value.replace(/\D/g, ''),
      key: value => value.replace(/^0+(?=\d)/, ''),
    },
    text: {
      mode: 'text',
      clean: value => value.replace(/[^\p{L}\s-]/gu, ''),
      key: value => value.trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' '),
    },
  };
  function mixOrder(list) {
    const ordered = [...list.children].sort((a, b) => a.dataset.pos - b.dataset.pos);
    list.append(...shuffled(ordered));
  }

  function renumber(list) {
    const items = [...list.children];
    items.forEach((li, i) => {
      li.querySelector('.quiz-order-num').textContent = i + 1;
      li.querySelector('[data-dir="-1"]').disabled = i === 0;
      li.querySelector('[data-dir="1"]').disabled = i === items.length - 1;
    });
  }

  function moveItem(list, li, dir) {
    const sibling = dir < 0 ? li.previousElementSibling : li.nextElementSibling;
    if (!sibling) return;
    const pair = [li, sibling];
    const before = pair.map(el => el.getBoundingClientRect().top);
    // Повторный клик продолжает движение из текущего положения.
    pair.forEach(el => el.moveAnimation?.cancel());
    if (dir < 0) sibling.before(li); else sibling.after(li);
    renumber(list);
    const btn = li.querySelector(`[data-dir="${dir}"]`);
    (btn.disabled ? li.querySelector(`[data-dir="${-dir}"]`) : btn).focus({ preventScroll: true });
    if (reduceMotion.matches) return;
    pair.forEach((el, i) => {
      const dy = before[i] - el.getBoundingClientRect().top;
      el.moveAnimation = el.animate({ transform: [`translateY(${dy}px)`, 'none'] }, { duration: 240, easing: EASE });
    });
  }

  // ---------- Фишки: sort и fill ----------
  // Фишку можно перетащить в группу / пропуск или нажать на неё:
  //   sort — фишка выбирается, затем нажатие по группе кладёт её туда;
  //   fill — фишка сразу встаёт в первый пустой пропуск.
  // Нажатие по уже разложенной фишке возвращает её в банк.
  const chipState = new WeakMap();

  function setupChips(q, mode, chips, pool, zones) {
    const st = { mode, chips, pool, zones, order: [], selected: null };
    chipState.set(q, st);
    chips.forEach(chip => {
      chip.type = 'button';
      chip.classList.add('quiz-chip');
      if (mode !== 'fill') chip.setAttribute('aria-pressed', 'false');
      Object.assign(chip.dataset, { slot: 'button', variant: 'secondary', size: 'default' });
    });
    fillPool(st);

    chips.forEach(chip => draggable(chip, {
      start() {
        selectChip(q, null);
        chip.getAnimations().forEach(a => a.cancel());
        chip.classList.add('is-dragging');
      },
      move(ev, dx, dy) {
        chip.style.transform = `translate(${dx}px, ${dy}px) rotate(${clamp(dx / 30, -6, 6)}deg) scale(1.06)`;
        const zone = targetAt(q, ev.clientX, ev.clientY, '.quiz-gap, .quiz-bin, .quiz-pool', chip);
        zones.concat(pool).forEach(z => z.classList.toggle('is-over', z === zone));
      },
      drop(ev, cancelled) {
        const zone = cancelled ? null : targetAt(q, ev.clientX, ev.clientY, '.quiz-gap, .quiz-bin, .quiz-pool', chip);
        zones.concat(pool).forEach(z => z.classList.remove('is-over'));
        moveChip(q, chip, zone === pool ? 'pool' : zone);
      },
    }));

    q.addEventListener('click', e => {
      if (locked(q)) return;
      const chip = e.target.closest('.quiz-chip');
      if (chip) {
        if (chip.parentElement !== pool) return moveChip(q, chip, 'pool');
        if (mode === 'fill') {
          const gap = zones.find(z => !z.querySelector('.quiz-chip'));
          return gap && moveChip(q, chip, gap);
        }
        return selectChip(q, st.selected === chip ? null : chip);
      }
      const zone = e.target.closest('.quiz-bin');
      if (zone && st.selected) moveChip(q, st.selected, zone);
    });
  }

  // Все фишки — в банк, в новом случайном порядке
  function fillPool(st) {
    st.order = shuffled(st.chips);
    st.pool.append(...st.order);
    syncZones(st);
  }

  // Возвращённая фишка встаёт на своё прежнее место в банке, а не в конец
  function putInPool(st, chip) {
    const i = st.order.indexOf(chip);
    const next = [...st.pool.children].find(c => st.order.indexOf(c) > i);
    st.pool.insertBefore(chip, next || null);
  }

  function syncZones(st) {
    st.zones.forEach(z => z.classList.toggle('is-filled', Boolean(z.querySelector('.quiz-chip'))));
    st.pool.classList.toggle('is-empty', !st.pool.children.length);
  }

  function selectChip(q, chip) {
    const st = chipState.get(q);
    if (st.selected) {
      st.selected.classList.remove('is-selected');
      st.selected.setAttribute('aria-pressed', 'false');
    }
    st.selected = chip;
    if (chip) {
      chip.classList.add('is-selected');
      chip.setAttribute('aria-pressed', 'true');
    }
    q.classList.toggle('has-selected', Boolean(chip));
  }

  // target: 'pool' — в банк, зона — туда, null — вернуть на место
  function moveChip(q, chip, target) {
    const st = chipState.get(q);
    const fromGap = chip.parentElement.closest('.quiz-gap');
    flip(st.chips, () => {
      chip.style.transform = '';
      chip.classList.remove('is-dragging');
      if (target === 'pool') putInPool(st, chip);
      else if (target && target.classList.contains('quiz-gap')) {
        // В занятом пропуске слова меняются местами
        const prev = target.querySelector('.quiz-chip');
        if (prev && prev !== chip) {
          if (fromGap) fromGap.append(prev); else putInPool(st, prev);
        }
        target.append(chip);
      } else if (target) target.querySelector('.quiz-bin-drop').append(chip);
      syncZones(st);
    });
    selectChip(q, null);
    q.classList.remove('is-missing');
  }

  function resetChips(q) {
    const st = chipState.get(q);
    selectChip(q, null);
    unmark(q);
    flip(st.chips, () => {
      st.chips.forEach(chip => { chip.disabled = false; });
      fillPool(st);
    });
  }

  // ---------- Пары: match ----------
  const matchState = new WeakMap();
  const PAIR_COLORS = 6;

  // Плавная кривая от правого края левого элемента к левому краю правого (координаты — внутри .quiz-match)
  function curve(box, x1, y1, x2, y2) {
    const c = Math.max((x2 - x1) / 2, 24);
    return `M${x1 - box.left} ${y1 - box.top} C${x1 - box.left + c} ${y1 - box.top}, ${x2 - box.left - c} ${y2 - box.top}, ${x2 - box.left} ${y2 - box.top}`;
  }

  function pairPath(st, left, right) {
    const box = st.box.getBoundingClientRect();
    const a = left.getBoundingClientRect(), b = right.getBoundingClientRect();
    return curve(box, a.right, a.top + a.height / 2, b.left, b.top + b.height / 2);
  }

  const pairOf = (st, item) => [...st.pairs.values()].find(p => p.left === item || p.right === item);

  function selectMatch(st, item) {
    if (st.selected) {
      st.selected.classList.remove('is-selected');
      st.selected.setAttribute('aria-pressed', 'false');
    }
    st.selected = item;
    if (item) {
      item.classList.add('is-selected');
      item.setAttribute('aria-pressed', 'true');
    }
    st.box.classList.toggle('has-selected', Boolean(item));
  }

  function connect(st, a, b) {
    const [left, right] = a.dataset.side === 'left' ? [a, b] : [b, a];
    disconnect(st, left);
    disconnect(st, right);
    const used = new Set([...st.pairs.values()].map(p => p.color));
    let color = 0;
    while (used.has(color)) color++;
    color %= PAIR_COLORS;

    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('class', 'quiz-match-line');
    path.setAttribute('pathLength', '1');
    path.setAttribute('d', pairPath(st, left, right));
    path.dataset.color = left.dataset.color = right.dataset.color = color;
    st.svg.appendChild(path);
    st.pairs.set(left, { left, right, path, color });
    if (!reduceMotion.matches) {
      path.animate({ strokeDashoffset: [1, 0] }, { duration: 280, easing: EASE });
      [left, right].forEach(el => el.animate({ transform: ['scale(.96)', 'none'] }, { duration: 380, easing: SPRING }));
    }
  }

  function disconnect(st, item) {
    const pair = pairOf(st, item);
    if (!pair) return;
    st.pairs.delete(pair.left);
    delete pair.left.dataset.color;
    delete pair.right.dataset.color;
    if (reduceMotion.matches) return pair.path.remove();
    pair.path.animate({ opacity: [1, 0] }, { duration: 200 }).finished.then(() => pair.path.remove(), () => pair.path.remove());
  }

  // ---------- Карточки: swipe ----------
  const swipeState = new WeakMap();

  // Карточки стопкой: верхняя активна, следующие выглядывают из-под неё
  function layoutDeck(st) {
    const left = st.cards.filter(c => !c.choice);
    st.cards.forEach(card => {
      const depth = left.indexOf(card);
      card.classList.toggle('is-top', depth === 0);
      card.setAttribute('aria-hidden', depth === 0 ? 'false' : 'true');
      if (depth < 0) return;
      card.style.setProperty('--depth', Math.min(depth, 3));
      card.style.zIndex = left.length - depth;
    });
    const done = st.cards.length - left.length;
    st.count.textContent = left.length ? `${done + 1} из ${st.cards.length}` : 'Готово';
    st.deck.classList.toggle('is-empty', !left.length);
    st.buttons.forEach(btn => { btn.disabled = !left.length || locked(st.deck); });
    st.undo.disabled = !st.history.length || locked(st.deck);
  }

  function swipeOut(q, card, choice) {
    const st = swipeState.get(q);
    if (!card || card.choice || locked(q)) return;
    const current = getComputedStyle(card);
    const from = current.transform;
    const opacity = current.opacity;
    card.getAnimations().forEach(a => a.cancel());
    const dir = choice === 'true' ? 1 : -1;
    card.choice = choice;
    st.history.push(card);
    card.classList.remove('is-dragging');
    card.style.transform = '';
    card.style.removeProperty('--lean');
    card.style.zIndex = st.cards.length + 1;

    const row = document.createElement('li');
    row.innerHTML = `<span>${card.querySelector('.quiz-card-text').innerHTML}</span><span data-slot="badge" data-variant="${choice === 'true' ? 'default' : 'secondary'}" class="badge${choice === 'true' ? ' badge--done' : ''}">${st.labels[choice === 'true' ? 1 : 0]}</span>`;
    st.log.appendChild(row);
    card.logRow = row;
    layoutDeck(st);
    q.classList.remove('is-missing');

    if (reduceMotion.matches) {
      card.classList.add('is-gone');
      return;
    }
    ImperialUI.motion.enter(row);
    const distance = st.deck.offsetWidth + 120;
    card.animate({
      transform: [from, `translateX(${dir * distance}px) translateY(-30px) rotate(${dir * 22}deg)`],
      opacity: [opacity, 0],
    }, { duration: 300, easing: 'cubic-bezier(.4, 0, .8, .3)' }).finished.then(() => {
      if (card.choice) card.classList.add('is-gone');
    }, () => {});
  }

  function undoSwipe(q) {
    const st = swipeState.get(q);
    if (locked(q)) return;
    const card = st.history.pop();
    if (!card) return;
    const dir = card.choice === 'true' ? 1 : -1;
    const current = getComputedStyle(card);
    const gone = card.classList.contains('is-gone');
    const from = gone ? `translateX(${dir * (st.deck.offsetWidth + 120)}px) rotate(${dir * 22}deg)` : current.transform;
    const opacity = gone ? 0 : current.opacity;
    card.getAnimations().forEach(a => a.cancel());
    card.choice = null;
    card.classList.remove('is-gone');
    card.logRow.remove();
    layoutDeck(st);
    if (reduceMotion.matches) return;
    card.animate({
      transform: [from, 'none'], opacity: [opacity, 1],
    }, { duration: 300, easing: EASE });
  }

  const TYPES = {
    game: I.game,
    single: {
      hint: 'Выберите один ответ',
      setup(q, name) { q.querySelectorAll('.quiz-option input').forEach(input => { input.type = 'radio'; input.dataset.slot = 'radio-group-item'; input.name = name; }); },
      answered: q => Boolean(q.querySelector('.quiz-option input:checked')),
      answer: chosenOptions,
      grade: q => gradeOptions(q, numbers(q.dataset.answer)),
      reset: resetInputs,
    },
    multi: {
      hint: 'Отметьте все правильные',
      setup(q, name) { q.querySelectorAll('.quiz-option input').forEach(input => { input.type = 'checkbox'; input.dataset.slot = 'checkbox'; input.name = name; }); },
      answered: q => Boolean(q.querySelector('.quiz-option input:checked')),
      answer: chosenOptions,
      grade: q => gradeOptions(q, numbers(q.dataset.answer)),
      reset: resetInputs,
    },
    order: {
      hint: 'Расставьте по порядку',
      setup(q) {
        const list = q.querySelector('.quiz-order');
        [...list.children].forEach((li, i) => optionIndex.set(li, i));
        mixOrder(list);
        [...list.children].forEach(li => {
          li.innerHTML = `<span class="quiz-order-num" aria-hidden="true"></span><span class="quiz-order-text">${li.innerHTML}</span>
            <span class="quiz-order-btns" data-slot="button-group" data-orientation="horizontal" role="group" aria-label="Изменить порядок">
              <button data-slot="button" data-variant="outline" data-size="icon" type="button" data-dir="-1" aria-label="Переместить выше"><span class="icon icon--arrow-up" aria-hidden="true"></span></button>
              <button data-slot="button" data-variant="outline" data-size="icon" type="button" data-dir="1" aria-label="Переместить ниже"><span class="icon icon--arrow-down" aria-hidden="true"></span></button>
            </span>`;
        });
        list.addEventListener('click', e => {
          const btn = e.target.closest('[data-dir]');
          if (btn && !btn.disabled) moveItem(list, btn.closest('li'), Number(btn.dataset.dir));
        });
        renumber(list);
      },
      answered: () => true,
      answer: q => [...q.querySelector('.quiz-order').children].map(originalNumber),
      grade(q) {
        let ok = true;
        [...q.querySelector('.quiz-order').children].forEach((li, i) => {
          const right = Number(li.dataset.pos) === i + 1;
          mark(li, right);
          if (!right) ok = false;
        });
        q.querySelectorAll('.quiz-order button').forEach(btn => { btn.disabled = true; });
        return ok;
      },
      reset(q) {
        const list = q.querySelector('.quiz-order');
        unmark(list);
        mixOrder(list);
        renumber(list);
      },
    },
    tf: {
      hint: 'Верно или неверно',
      setup(q, name) {
        q.querySelectorAll('.quiz-tf').forEach((row, k) => {
          row.innerHTML = `<span class="quiz-tf-text">${row.innerHTML}</span>
            <span class="quiz-tf-btns" data-slot="toggle-group" role="radiogroup" aria-label="Оценка утверждения">
              <label><input type="radio" name="${name}-${k}" value="true"><span data-slot="toggle" data-variant="outline" data-size="default">Верно</span></label>
              <label><input type="radio" name="${name}-${k}" value="false"><span data-slot="toggle" data-variant="outline" data-size="default">Неверно</span></label>
            </span>`;
        });
      },
      answered: q => [...q.querySelectorAll('.quiz-tf')].every(row => row.querySelector('input:checked')),
      answer: q => [...q.querySelectorAll('.quiz-tf input:checked')].map(input => input.value),
      grade(q) {
        let ok = true;
        q.querySelectorAll('.quiz-tf').forEach(row => {
          const right = row.querySelector('input:checked').value === row.dataset.answer;
          mark(row, right);
          if (!right) ok = false;
        });
        q.querySelectorAll('.quiz-tf input').forEach(input => { input.disabled = true; });
        return ok;
      },
      reset: resetInputs,
    },
    input: {
      hint: 'Впишите ответ',
      setup(q) {
        const input = q.querySelector('.quiz-input');
        input.dataset.slot = 'input';
        const format = FORMATS[q.dataset.format];
        const max = parseInt(q.dataset.max, 10) || (format && format.max);
        if (max) input.maxLength = max;
        if (!format) return;
        input.inputMode = format.mode;
        input.addEventListener('input', e => {
          const value = format.clean(input.value, (e.inputType || '').startsWith('delete'));
          if (value !== input.value) input.value = value;
        });
      },
      answered: q => q.querySelector('.quiz-input').value.trim() !== '',
      answer: q => [q.querySelector('.quiz-input').value],
      grade(q) {
        const input = q.querySelector('.quiz-input');
        const format = FORMATS[q.dataset.format];
        const key = format ? format.key : normalize;
        const ok = q.dataset.answer.split('|').map(key).includes(key(input.value));
        mark(input, ok);
        input.readOnly = true;
        return ok;
      },
      reset(q) {
        const input = q.querySelector('.quiz-input');
        unmark(q);
        input.value = '';
        input.readOnly = false;
      },
    },
    match: {
      hint: 'Соедините пары',
      setup(q) {
        const list = q.querySelector('.quiz-match');
        const box = document.createElement('div');
        box.className = 'quiz-match';
        box.innerHTML = '<svg class="quiz-match-lines" aria-hidden="true"></svg><div class="quiz-match-col"></div><div class="quiz-match-col"></div>';
        const [svg, leftCol, rightCol] = box.children;
        const item = (span, key, side) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'quiz-match-item';
          btn.setAttribute('aria-pressed', 'false');
          Object.assign(btn.dataset, { slot: 'button', variant: 'outline', size: 'default' });
          btn.dataset.key = key;
          btn.dataset.side = side;
          btn.innerHTML = span.innerHTML;
          return btn;
        };
        const rows = [...list.children];
        const lefts = rows.map((row, i) => item(row.children[0], i, 'left'));
        const rights = rows.map((row, i) => item(row.children[1], i, 'right'));
        leftCol.append(...lefts);
        rightCol.append(...shuffled(rights));
        list.replaceWith(box);

        const st = { box, svg, rightCol, lefts, rights, pairs: new Map(), selected: null };
        matchState.set(q, st);

        box.addEventListener('click', e => {
          const it = e.target.closest('.quiz-match-item');
          if (!it || locked(q)) return;
          q.classList.remove('is-missing');
          if (pairOf(st, it)) {
            disconnect(st, it);
            return selectMatch(st, it);
          }
          const sel = st.selected;
          if (!sel || sel === it || sel.dataset.side === it.dataset.side) return selectMatch(st, sel === it ? null : it);
          connect(st, sel, it);
          selectMatch(st, null);
        });

        // Мышью пару можно «протянуть» линией от одного элемента к другому
        let temp = null;
        lefts.concat(rights).forEach(it => draggable(it, {
          mouseOnly: true,
          start() {
            disconnect(st, it);
            selectMatch(st, it);
            temp = document.createElementNS(SVG_NS, 'path');
            temp.setAttribute('class', 'quiz-match-line is-temp');
            svg.appendChild(temp);
          },
          move(ev) {
            const b = st.box.getBoundingClientRect(), r = it.getBoundingClientRect();
            const y = r.top + r.height / 2;
            temp.setAttribute('d', it.dataset.side === 'left'
              ? curve(b, r.right, y, ev.clientX, ev.clientY)
              : curve(b, ev.clientX, ev.clientY, r.left, y));
          },
          drop(ev, cancelled) {
            temp.remove();
            const target = cancelled ? null : targetAt(q, ev.clientX, ev.clientY, '.quiz-match-item');
            if (target && target.dataset.side !== it.dataset.side) {
              connect(st, it, target);
              selectMatch(st, null);
            }
          },
        }));

        // Линии следуют за элементами при смене ширины (поворот телефона, сворачивание меню)
        if ('ResizeObserver' in window) {
          new ResizeObserver(() => st.pairs.forEach(p => p.path.setAttribute('d', pairPath(st, p.left, p.right)))).observe(box);
        }
      },
      answered: q => matchState.get(q).pairs.size === matchState.get(q).lefts.length,
      answer(q) {
        const {lefts, pairs} = matchState.get(q);
        return lefts.map(left => String(Number(pairs.get(left).right.dataset.key) + 1));
      },
      grade(q) {
        const st = matchState.get(q);
        let ok = true;
        selectMatch(st, null);
        st.pairs.forEach(({ left, right, path }) => {
          const good = left.dataset.key === right.dataset.key;
          [left, right, path].forEach(el => mark(el, good));
          if (!good) ok = false;
        });
        st.lefts.concat(st.rights).forEach(btn => { btn.disabled = true; });
        return ok;
      },
      reset(q) {
        const st = matchState.get(q);
        selectMatch(st, null);
        st.pairs.forEach(p => p.path.remove());
        st.pairs.clear();
        unmark(q);
        st.lefts.concat(st.rights).forEach(btn => {
          btn.disabled = false;
          delete btn.dataset.color;
        });
        flip(st.rights, () => st.rightCol.append(...shuffled(st.rights)));
      },
    },
    sort: {
      hint: 'Разложите по группам',
      setup(q) {
        const box = q.querySelector('.quiz-sort');
        const bins = [...box.querySelectorAll('.quiz-bin')];
        const chips = [...box.querySelectorAll('.quiz-chip')].map(span => {
          const chip = document.createElement('button');
          chip.innerHTML = span.innerHTML;
          chip.dataset.bin = span.dataset.bin;
          return chip;
        });
        bins.forEach(bin => {
          bin.innerHTML = `<button class="quiz-bin-title" data-slot="button" data-variant="ghost" data-size="default" type="button">${bin.innerHTML}</button><div class="quiz-bin-drop"></div>`;
        });
        const pool = document.createElement('div');
        pool.className = 'quiz-pool';
        const binsWrap = document.createElement('div');
        binsWrap.className = 'quiz-bins';
        binsWrap.style.setProperty('--bins', bins.length);
        binsWrap.append(...bins);
        box.replaceChildren(pool, binsWrap);
        setupChips(q, 'sort', chips, pool, bins);
      },
      answered: q => chipState.get(q).pool.children.length === 0,
      answer: q => chipState.get(q).chips.map(chip => chip.closest('.quiz-bin').dataset.bin),
      grade(q) {
        let ok = true;
        chipState.get(q).chips.forEach(chip => {
          const right = chip.closest('.quiz-bin').dataset.bin === chip.dataset.bin;
          mark(chip, right);
          if (!right) ok = false;
          chip.disabled = true;
        });
        return ok;
      },
      reset: resetChips,
    },
    fill: {
      hint: 'Вставьте пропущенные слова',
      setup(q) {
        const gaps = [...q.querySelectorAll('.quiz-gap')];
        const words = gaps.map(gap => gap.textContent.trim());
        gaps.forEach((gap, i) => {
          gap.dataset.answer = words[i];
          gap.textContent = '';
        });
        const extra = (q.dataset.extra || '').split('|').map(s => s.trim()).filter(Boolean);
        const chips = words.concat(extra).map(word => {
          const chip = document.createElement('button');
          chip.textContent = word;
          return chip;
        });
        const pool = document.createElement('div');
        pool.className = 'quiz-pool';
        q.querySelector('.quiz-fill').after(pool);
        setupChips(q, 'fill', chips, pool, gaps);
      },
      answered: q => chipState.get(q).zones.every(gap => gap.querySelector('.quiz-chip')),
      answer: q => chipState.get(q).zones.map(gap => gap.querySelector('.quiz-chip').textContent),
      grade(q) {
        const st = chipState.get(q);
        let ok = true;
        st.zones.forEach(gap => {
          const right = gap.querySelector('.quiz-chip').textContent === gap.dataset.answer;
          mark(gap, right);
          if (!right) ok = false;
        });
        st.chips.forEach(chip => { chip.disabled = true; });
        return ok;
      },
      reset: resetChips,
    },
    swipe: {
      hint: 'Смахните каждую карточку влево или вправо',
      setup(q) {
        const original = [...q.querySelectorAll('.quiz-card')];
        const cards = I.shuffle(original);
        const labels = (q.dataset.labels || 'Миф|Правда').split('|');
        const wrap = document.createElement('div');
        wrap.className = 'quiz-swipe';
        wrap.innerHTML = `
          <div class="quiz-deck" tabindex="0" aria-label="Карточки: стрелка влево — «${labels[0]}», вправо — «${labels[1]}»">
            <div class="quiz-deck-done"><span class="icon icon--check" aria-hidden="true"></span>Все карточки разобраны</div>
          </div>
          <div class="quiz-swipe-bar" role="group" aria-label="Оценка карточки">
            <button data-slot="button" data-variant="outline" data-size="lg" class="quiz-swipe-btn quiz-swipe-btn--no" type="button" data-choice="false"><span class="icon icon--arrow-left" aria-hidden="true"></span>${labels[0]}</button>
            <span class="quiz-swipe-mid">
              <span class="quiz-swipe-count" data-slot="badge" data-variant="secondary" aria-live="polite"></span>
              <button class="quiz-swipe-undo" data-slot="button" data-variant="ghost" data-size="icon" type="button" aria-label="Вернуть карточку"><span class="icon icon--undo" aria-hidden="true"></span></button>
            </span>
            <button data-slot="button" data-variant="outline" data-size="lg" class="quiz-swipe-btn quiz-swipe-btn--yes" type="button" data-choice="true">${labels[1]}<span class="icon icon--arrow-right" aria-hidden="true"></span></button>
          </div>
          <ol class="quiz-swipe-log"></ol>`;
        cards[0].before(wrap);
        const deck = wrap.querySelector('.quiz-deck');
        cards.forEach(card => {
          card.innerHTML = `<span class="quiz-card-stamp quiz-card-stamp--no">${labels[0]}</span><span class="quiz-card-stamp quiz-card-stamp--yes">${labels[1]}</span><span class="quiz-card-text">${card.innerHTML}</span>`;
          deck.appendChild(card);
          draggable(card, {
            start() {
              card.getAnimations().forEach(a => a.cancel());
              card.classList.add('is-dragging');
            },
            move(ev, dx) {
              card.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`;
              card.style.setProperty('--lean', clamp(dx / 110, -1, 1));
            },
            drop(ev, cancelled, dx) {
              if (!cancelled && Math.abs(dx) > Math.min(110, deck.offsetWidth / 4)) return swipeOut(q, card, dx > 0 ? 'true' : 'false');
              const from = card.style.transform;
              card.classList.remove('is-dragging');
              card.style.transform = '';
              card.style.removeProperty('--lean');
              if (!reduceMotion.matches && from) card.animate({ transform: [from, 'none'] }, { duration: 280, easing: SPRING });
            },
          });
        });

        const st = {
          deck, cards, original, labels, history: [],
          log: wrap.querySelector('.quiz-swipe-log'),
          count: wrap.querySelector('.quiz-swipe-count'),
          undo: wrap.querySelector('.quiz-swipe-undo'),
          buttons: [...wrap.querySelectorAll('.quiz-swipe-btn')],
        };
        swipeState.set(q, st);
        const top = () => cards.find(c => !c.choice);
        st.buttons.forEach(btn => btn.addEventListener('click', () => swipeOut(q, top(), btn.dataset.choice)));
        st.undo.addEventListener('click', () => undoSwipe(q));
        deck.addEventListener('keydown', e => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            swipeOut(q, top(), e.key === 'ArrowRight' ? 'true' : 'false');
          }
        });
        layoutDeck(st);
      },
      answered: q => swipeState.get(q).cards.every(c => c.choice),
      answer: q => swipeState.get(q).original.map(card => card.choice),
      grade(q) {
        const st = swipeState.get(q);
        let ok = true;
        st.history.forEach(card => {
          const right = card.choice === card.dataset.answer;
          mark(card.logRow, right);
          if (!right) ok = false;
        });
        return ok;
      },
      reset(q) {
        const st = swipeState.get(q);
        st.cards.forEach(card => {
          card.getAnimations().forEach(a => a.cancel());
          card.choice = null;
          card.classList.remove('is-gone');
        });
        st.cards.splice(0, st.cards.length, ...I.shuffle(st.cards));
        st.history = [];
        st.log.replaceChildren();
        layoutDeck(st);
      },
    },
    range: {
      hint: 'Выберите значение на шкале',
      setup(q) {
        const min = Number(q.dataset.min || 0), max = Number(q.dataset.max || 100), step = Number(q.dataset.step || 1);
        // Бегунок стартует с середины шкалы, но не на верном ответе
        const [lo, hi = lo] = q.dataset.answer.split('-').map(Number);
        let start = Math.round((min + max) / 2 / step) * step;
        if (start >= lo && start <= hi) start = min;
        const units = (q.dataset.unit || '').split('|');
        const box = document.createElement('div');
        box.className = 'quiz-range';
        box.innerHTML = `
          <output class="quiz-range-value"><b></b> <span></span></output>
          <div class="quiz-range-track">
            <input type="range" min="${min}" max="${max}" step="${step}" aria-label="Ответ">
            <span class="quiz-range-answer" hidden></span>
          </div>
          <div class="quiz-range-scale"><span>${min}</span><span>${max}</span></div>`;
        q.querySelector('.quiz-question').after(box);
        const input = box.querySelector('input');
        const num = box.querySelector('b');
        const unit = box.querySelector('output span');
        const pct = v => (v - min) / (max - min) * 100;

        const render = () => {
          const v = Number(input.value);
          num.textContent = v;
          unit.textContent = plural(v, units);
          input.style.setProperty('--fill', pct(v) + '%');
        };
        input.addEventListener('input', () => {
          box.classList.add('is-touched');
          render();
        });
        box.reset = () => {
          input.value = start;
          box.classList.remove('is-touched');
          render();
        };
        box.pct = pct;
        box.reset();
      },
      answered: q => q.querySelector('.quiz-range').classList.contains('is-touched'),
      answer: q => [q.querySelector('.quiz-range input').value],
      grade(q) {
        const box = q.querySelector('.quiz-range');
        const input = box.querySelector('input');
        const [lo, hi = lo] = q.dataset.answer.split('-').map(Number);
        const ok = Number(input.value) >= lo && Number(input.value) <= hi;
        mark(box, ok);
        input.disabled = true;
        if (!ok) {
          const answer = box.querySelector('.quiz-range-answer');
          answer.textContent = lo === hi ? lo : `${lo}–${hi}`;
          // Центр бегунка ходит от thumb/2 до (100% − thumb/2)
          answer.style.left = `calc(var(--thumb) / 2 + (100% - var(--thumb)) * ${box.pct((lo + hi) / 2) / 100})`;
          answer.hidden = false;
        }
        return ok;
      },
      reset(q) {
        const box = q.querySelector('.quiz-range');
        unmark(q);
        box.querySelector('input').disabled = false;
        box.querySelector('.quiz-range-answer').hidden = true;
        box.reset();
      },
    },
    pick: {
      hint: 'Найдите ошибки в тексте',
      setup(q) {
        const text = q.querySelector('.quiz-pick');
        const items = [...text.querySelectorAll(':scope > span')];
        const total = items.filter(s => s.hasAttribute('data-wrong')).length;
        const counter = document.createElement('div');
        counter.className = 'quiz-pick-count';
        text.after(counter);
        items.forEach(s => {
          s.classList.add('quiz-pick-item');
          s.setAttribute('role', 'checkbox');
          s.setAttribute('aria-checked', 'false');
          s.tabIndex = 0;
        });
        text.update = () => {
          const n = text.querySelectorAll('.is-picked').length;
          counter.innerHTML = `Отмечено: <b>${n}</b> из ${total}`;
          counter.classList.toggle('is-full', n === total);
        };
        const toggle = s => {
          if (locked(q)) return;
          const on = s.classList.toggle('is-picked');
          s.setAttribute('aria-checked', on);
          q.classList.remove('is-missing');
          text.update();
        };
        text.addEventListener('click', e => {
          const s = e.target.closest('.quiz-pick-item');
          if (s) toggle(s);
        });
        text.addEventListener('keydown', e => {
          const s = e.target.closest('.quiz-pick-item');
          if (s && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            toggle(s);
          }
        });
        text.update();
      },
      answered: q => Boolean(q.querySelector('.quiz-pick-item.is-picked')),
      answer: q => [...q.querySelectorAll('.quiz-pick-item')]
        .flatMap((item, i) => item.classList.contains('is-picked') ? [String(i + 1)] : []),
      grade(q) {
        let ok = true;
        q.querySelectorAll('.quiz-pick-item').forEach(s => {
          const wrong = s.hasAttribute('data-wrong');
          const picked = s.classList.contains('is-picked');
          if (picked) mark(s, wrong);
          s.classList.toggle('is-missed', wrong && !picked);
          if (wrong !== picked) ok = false;
          s.tabIndex = -1;
        });
        return ok;
      },
      reset(q) {
        unmark(q);
        q.querySelectorAll('.quiz-pick-item').forEach(s => {
          s.classList.remove('is-picked', 'is-missed');
          s.setAttribute('aria-checked', 'false');
          s.tabIndex = 0;
        });
        q.querySelector('.quiz-pick').update();
      },
    },
  };
  const typeOf = q => TYPES[q.dataset.type] || TYPES.single;

  quizzes.forEach((quiz, qi) => {
    const questions = [...quiz.querySelectorAll('.quiz-q')];
    const submit = quiz.querySelector('.quiz-submit');
    Object.assign(submit.dataset, { slot: 'button', variant: 'default', size: 'lg' });
    const threshold = parseInt(quiz.dataset.pass || I.site.passPercent, 10);

    const goal = quiz.closest('.doc-content')?.querySelector('[data-quiz-goal]');
    if (goal) goal.textContent = `Порог зачёта — ${threshold}%. Нужно решить минимум ${Math.ceil(questions.length * threshold / 100)} из ${questions.length}.`;

    // Нумерация, подсказка к типу и уникальные name — чтобы не прописывать вручную
    questions.forEach((q, i) => {
      const type = typeOf(q);
      if (!q.querySelector('.quiz-num')) {
        const num = document.createElement('div');
        num.className = 'quiz-num';
        num.innerHTML = `<span data-slot="badge" data-variant="secondary">Вопрос ${i + 1} из ${questions.length}</span> <span class="quiz-hint">${type.hint}</span>`;
        q.prepend(num);
      }
      mixOptions(q);
      type.setup(q, `quiz-${qi}-q${i}`);
      const clear = () => q.classList.remove('is-missing');
      q.addEventListener('change', clear);
      q.addEventListener('input', clear);
      q.addEventListener('click', clear);
    });

    // Прошлый результат (обновляется после каждой проверки)
    let prev = null;
    function showPrev() {
      const saved = I && slug ? I.progress.quizResult(slug) : null;
      if (!saved) return;
      if (!prev) {
        prev = document.createElement('p');
        prev.className = 'quiz-prev';
        quiz.prepend(prev);
      }
      prev.innerHTML = `Ваш прошлый результат: <span data-slot="badge" data-variant="${saved.passed ? 'default' : 'secondary'}" class="badge${saved.passed ? ' badge--done' : ''}">${saved.score} из ${saved.total}${saved.passed ? ' · сдан' : ''}</span>`;
    }
    showPrev();

    const result = document.createElement('div');
    result.className = 'quiz-result';
    result.hidden = true;
    result.setAttribute('aria-live', 'polite');
    quiz.appendChild(result);

    let celebration;
    async function check() {
      if (quiz.inert || quiz.classList.contains('is-checked')) return;
      const missing = questions.filter(q => !typeOf(q).answered(q));
      if (missing.length) {
        missing.forEach(q => q.classList.remove('is-missing'));
        void quiz.offsetWidth; // один пересчёт вместо отдельного для каждого задания
        missing.forEach(q => q.classList.add('is-missing'));
        scrollToCenter(missing[0]);
        return;
      }

      let saved;
      if (I.current?.type === 'quiz' && !window.accountProfile.preview) {
        const answers = questions.map(q => typeOf(q).answer(q));
        submit.disabled = true;
        quiz.inert = true;
        try {
          saved = await accountStorage.complete(answers);
        } catch {
          // Хранилище уже показало ошибку. Оставляем ответы для повторной отправки.
          return;
        } finally {
          quiz.inert = false;
          submit.disabled = false;
        }
      }

      // Локально подсвечиваем ответы. Только в предпросмотре считаем результат сами.
      let localScore = 0;
      questions.forEach(q => {
        const ok = typeOf(q).grade(q);
        q.classList.toggle('is-right', ok);
        if (ok) localScore++;
      });

      const {score, total, pass, passed} = saved ?? {
        score: localScore, total: questions.length, pass: threshold,
        passed: localScore * 100 >= threshold * questions.length,
      };
      quiz.classList.add('is-checked');
      submit.hidden = true;

      result.hidden = false;
      result.classList.toggle('is-passed', passed);
      result.innerHTML = `
        <div class="quiz-score">${score} из ${total}</div>
        <div class="quiz-verdict">${passed && score === total ? 'Идеально! Тест сдан' : passed ? 'Отлично — тест сдан' : `Нужно ${pass}% правильных ответов. Повторите уроки модуля и попробуйте снова`}</div>
        <div class="quiz-actions" style="justify-content:center;flex-wrap:wrap;margin-top:16px">
          <button class="btn btn--ghost quiz-retry" data-slot="button" data-variant="outline" data-size="default" type="button">Пройти заново</button>
        </div>`;
      result.querySelector('.quiz-retry').addEventListener('click', reset);
      // Прокручиваем после раскрытия — иначе результат сдвинется во время прокрутки
      expand([...quiz.querySelectorAll('.quiz-explain')]).then(() => {
        if (!quiz.classList.contains('is-checked')) return;
        scrollToCenter(result);
        if (passed && I?.confetti && !reduceMotion.matches) celebration = setTimeout(I.confetti, 350);
      });

      // Последний тест сдан — обучение пройдено: кнопка к сертификату и поздравление
      if (passed && I && I.certificateUrl && I.progress.overall().percent === 100) {
        const actions = result.querySelector('.quiz-actions');
        actions.insertAdjacentHTML('afterbegin', `<a class="btn btn--gold" data-slot="button" data-variant="default" data-size="default" href="${I.certificateUrl}">${I.icon('graduation')} Получить сертификат</a>`);
        I.toast(Object.assign(I.message('courseDone'), { href: I.certificateUrl, duration: 9000 }));
      }
    }

    function reset() {
      clearTimeout(celebration);
      quiz.getAnimations({ subtree: true }).forEach(a => a.cancel());
      showPrev();
      quiz.classList.remove('is-checked');
      questions.forEach(q => {
        q.classList.remove('is-right');
        typeOf(q).reset(q);
        mixOptions(q);
      });
      result.hidden = true;
      submit.hidden = false;
      ImperialUI.motion.enter(questions[0]);
      scrollToCenter(questions[0]);
    }

    if (submit) submit.addEventListener('click', check);
  });
})();
