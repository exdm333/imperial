// Уроки: оживляет текст и подключает интерактивные блоки. Примеры всех блоков — в pages/template.html.
// Само, без разметки (в уроках и справочнике, кроме тестов и инструментов):
//   — абзацы, таблицы и скриншоты мягко всплывают при прокрутке, строки таблиц — по очереди;
//   — списки, шаги, карточки и этапы появляются по одному, номера шагов и значки карточек «выпрыгивают»;
//   — плашки выезжают слева, значок «Важно» / «Ошибка» дважды пульсирует;
//   — список после заголовка «Итог» — с галочками, которые отмечаются по очереди;
//   — над разделами h2 — «Часть N из M» и прорисовывающаяся золотая линия;
//   — верный ответ в «Проверьте себя» — вспышка искр, первая карточка-перевёртыш подсказывает, что её можно перевернуть;
//   — урок засчитан — внизу всплывает «Урок пройден».
// Блоки для уроков:
//   .chat        — диалог, реплики появляются по очереди с «печатает…»:
//                  <div class="chat"><p data-who="Клиент">…</p><p data-who="Вы" data-me>…</p></div>
//   .quick-check — «Проверьте себя»: вопрос с мгновенным ответом (data-answer — номер верной кнопки с 1):
//                  <div class="quick-check" data-answer="2"><p>Вопрос</p><button>…</button>… <p class="quick-check-explain">…</p></div>
//   .flashcards  — карточки-перевёртыши: <div class="flashcards"><div class="flashcard"><div>Лицо</div><div>Оборот</div></div>…</div>
//   .key-idea    — главная мысль крупно: <blockquote class="key-idea">…</blockquote>
// Должен загружаться до reveal.js — расставляет data-reveal, которые тот подхватит.
(function () {
  const I = window.Imperial;
  const article = document.querySelector('.doc-content');
  if (!article) return;
  const page = I && I.current;
  if (page && (page.tool || page.type === 'quiz')) return;

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const EASE = 'cubic-bezier(.22, .61, .36, 1)';
  const hasIO = 'IntersectionObserver' in window;

  // Вызывает fn один раз, когда элемент показался на экране
  function whenVisible(elements, fn, options) {
    if (!hasIO || reduceMotion.matches) return elements.forEach(fn);
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      observer.unobserve(entry.target);
      fn(entry.target);
    }), options);
    elements.forEach(el => observer.observe(el));
  }

  // ---------- Мягкое появление текста ----------
  const AUTO = 'p, ul, ol, .table-wrap, .shot-img, .shot, .caption, .faq, .key-idea, .chat, .quick-check, .check-group, .callout, .swap-demo, .cell-helper, h2, h3';
  const STAGGER = '.list, .steps, .grid-2, .grid-3, .timeline, .hacks, .flashcards';
  const STYLE = [['.key-idea, .shot-img, .shot, .swap-demo', 'scale'], ['.callout', 'left']];
  [...article.children].forEach(el => {
    if (el.matches('.lead') || el.hasAttribute('data-reveal') || el.hasAttribute('data-stagger')) return;
    if (el.matches(STAGGER)) return el.setAttribute('data-stagger', '');
    if (!el.matches(AUTO)) return;
    const style = STYLE.find(([selector]) => el.matches(selector));
    el.setAttribute('data-reveal', style ? style[1] : 'soft');
  });

  // Строки таблиц появляются по очереди вслед за таблицей
  article.querySelectorAll('.table-wrap[data-reveal] tbody').forEach(tbody => {
    [...tbody.rows].forEach((tr, i) => tr.style.setProperty('--r', i));
  });

  // ---------- Разделы: «Часть N из M» (только в уроках — в справочнике разделы не по порядку) ----------
  const chapters = [...article.querySelectorAll(':scope > h2')];
  if (chapters.length > 1 && !(page && page.reference)) chapters.forEach((h, i) => { h.dataset.chapter = `Часть ${i + 1} из ${chapters.length}`; });

  // ---------- «Итог»: галочки вместо ромбиков ----------
  chapters.filter(h => /^итог/i.test(h.textContent.trim())).forEach(h => {
    const list = h.nextElementSibling;
    if (list && list.matches('.list')) list.classList.add('list--summary');
  });

  // ---------- Диалог ----------
  article.querySelectorAll('.chat').forEach(chat => {
    const lines = [...chat.querySelectorAll(':scope > p')];
    lines.forEach(p => {
      p.classList.add('chat-line');
      if (p.hasAttribute('data-me')) p.classList.add('chat-line--me');
      p.innerHTML = `${p.dataset.who ? `<span class="chat-who">${p.dataset.who}</span>` : ''}<span class="chat-text">${p.innerHTML}</span><span class="chat-typing" aria-hidden="true"><i></i><i></i><i></i></span>`;
    });
    if (reduceMotion.matches || !hasIO) return lines.forEach(p => p.classList.add('is-shown'));
    chat.classList.add('is-waiting');
    whenVisible([chat], () => {
      // «Печатает» тем дольше, чем длиннее реплика
      let t = 200;
      lines.forEach(p => {
        const typing = Math.min(400 + p.textContent.length * 14, 1500);
        setTimeout(() => p.classList.add('is-typing'), t);
        t += typing;
        setTimeout(() => p.classList.add('is-shown'), t);
        t += 350;
      });
    }, { threshold: 0.35 });
  });

  // ---------- «Проверьте себя» ----------
  // Искры от кружка верного ответа
  function sparkle(btn) {
    if (reduceMotion.matches || !btn.animate) return;
    const burst = document.createElement('span');
    burst.className = 'qc-burst';
    burst.setAttribute('aria-hidden', 'true');
    const COUNT = 12;
    for (let k = 0; k < COUNT; k++) {
      const dot = document.createElement('i');
      burst.append(dot);
      const angle = k / COUNT * Math.PI * 2 + Math.random() * 0.4;
      const dist = 22 + Math.random() * 20;
      dot.animate([
        { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(angle) * dist}px), calc(-50% + ${Math.sin(angle) * dist}px)) scale(.2)`, opacity: 0 },
      ], { duration: 650 + Math.random() * 250, easing: EASE, fill: 'forwards' });
    }
    btn.append(burst);
    setTimeout(() => burst.remove(), 1000);
  }

  article.querySelectorAll('.quick-check').forEach(box => {
    const answer = parseInt(box.dataset.answer, 10) - 1;
    const buttons = [...box.querySelectorAll(':scope > button')];
    const explain = box.querySelector('.quick-check-explain');
    const head = document.createElement('div');
    head.className = 'quick-check-head';
    head.innerHTML = `${I ? I.icon('help') : ''}<span>Проверьте себя</span>`;
    box.prepend(head);
    const options = document.createElement('div');
    options.className = 'quick-check-options';
    buttons[0].before(options);
    options.append(...buttons);
    buttons.forEach(btn => {
      btn.type = 'button';
      btn.className = 'quick-check-option';
    });

    options.addEventListener('click', e => {
      const btn = e.target.closest('.quick-check-option');
      if (!btn || box.classList.contains('is-answered')) return;
      const ok = buttons.indexOf(btn) === answer;
      box.classList.add('is-answered', ok ? 'is-right' : 'is-miss');
      btn.classList.add(ok ? 'is-correct' : 'is-wrong');
      if (ok) sparkle(btn);
      if (!ok && buttons[answer]) setTimeout(() => buttons[answer].classList.add('is-correct'), 350);
      buttons.forEach(b => { b.disabled = true; });
      head.querySelector('span').textContent = ok ? 'Верно!' : 'Не совсем — вот правильный ответ';
      if (explain && !reduceMotion.matches) {
        explain.animate({ opacity: [0, 1], transform: ['translateY(-6px)', 'none'] }, { duration: 420, delay: ok ? 0 : 300, easing: EASE, fill: 'backwards' });
      }
    });
  });

  // ---------- Карточки-перевёртыши ----------
  article.querySelectorAll('.flashcard').forEach(card => {
    const [front, back] = card.children;
    if (!front || !back) return;
    card.innerHTML = `<div class="flashcard-inner">
      <div class="flashcard-face flashcard-front"><div>${front.innerHTML}</div><small>${I ? I.icon('swap') : ''}Нажмите, чтобы перевернуть</small></div>
      <div class="flashcard-face flashcard-back"><div>${back.innerHTML}</div></div>
    </div>`;
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-pressed', 'false');
    const flip = () => card.setAttribute('aria-pressed', card.classList.toggle('is-flipped'));
    card.addEventListener('click', flip);
    card.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        flip();
      }
    });
  });

  // ---------- «Урок пройден» ----------
  if (!I || !page || page.reference || I.progress.isDone(page.slug)) return;
  function celebrate() {
    if (!I.progress.isDone(page.slug)) return;
    document.removeEventListener('imperial:progress', celebrate);
    const toast = document.createElement('div');
    toast.className = 'lesson-toast';
    toast.setAttribute('role', 'status');
    toast.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7 12.5l3.2 3.2L17 9"/></svg><span><b>Урок пройден</b>${I.progress.next() ? 'Можно переходить к следующему' : 'Всё обучение завершено!'}</span>`;
    document.body.appendChild(toast);
    requestAnimationFrame(() => requestAnimationFrame(() => toast.classList.add('is-shown')));
    setTimeout(() => {
      toast.classList.remove('is-shown');
      setTimeout(() => toast.remove(), 600);
    }, 3600);
  }
  document.addEventListener('imperial:progress', celebrate);
})();
