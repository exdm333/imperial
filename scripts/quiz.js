// Тесты. Примеры всех типов — в pages/basics-test.html.
//   <div class="quiz" data-pass="80">                 — процент для зачёта (по умолчанию 80)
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
(function () {
  const I = window.Imperial;
  const quizzes = document.querySelectorAll('.quiz');
  if (!quizzes.length) return;

  const slug = I && I.currentSlug;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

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
      }, { duration: 380, easing: 'cubic-bezier(.22, .61, .36, 1)' });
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
    q.querySelectorAll('.quiz-option').forEach((opt, i) => {
      const input = opt.querySelector('input');
      const right = answers.includes(i);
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
  const initialOrder = new WeakMap();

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
    if (dir < 0) sibling.before(li); else sibling.after(li);
    renumber(list);
    const btn = li.querySelector(`[data-dir="${dir}"]`);
    (btn.disabled ? li.querySelector(`[data-dir="${-dir}"]`) : btn).focus();
    if (reduceMotion.matches) return;
    pair.forEach((el, i) => {
      const dy = before[i] - el.getBoundingClientRect().top;
      el.animate({ transform: [`translateY(${dy}px)`, 'none'] }, { duration: 280, easing: 'cubic-bezier(.22, .61, .36, 1)' });
    });
  }

  const TYPES = {
    single: {
      hint: 'Выберите один ответ',
      setup(q, name) { q.querySelectorAll('.quiz-option input').forEach(input => { input.type = 'radio'; input.name = name; }); },
      answered: q => Boolean(q.querySelector('.quiz-option input:checked')),
      grade: q => gradeOptions(q, numbers(q.dataset.answer)),
      reset: resetInputs,
    },
    multi: {
      hint: 'Отметьте все правильные',
      setup(q, name) { q.querySelectorAll('.quiz-option input').forEach(input => { input.type = 'checkbox'; input.name = name; }); },
      answered: q => Boolean(q.querySelector('.quiz-option input:checked')),
      grade: q => gradeOptions(q, numbers(q.dataset.answer)),
      reset: resetInputs,
    },
    order: {
      hint: 'Расставьте по порядку',
      setup(q) {
        const list = q.querySelector('.quiz-order');
        initialOrder.set(list, [...list.children]);
        [...list.children].forEach(li => {
          li.innerHTML = `<span class="quiz-order-num" aria-hidden="true"></span><span class="quiz-order-text">${li.innerHTML}</span>
            <span class="quiz-order-btns">
              <button class="icon-btn" type="button" data-dir="-1" aria-label="Переместить выше"><span class="icon icon--arrow-up" aria-hidden="true"></span></button>
              <button class="icon-btn" type="button" data-dir="1" aria-label="Переместить ниже"><span class="icon icon--arrow-down" aria-hidden="true"></span></button>
            </span>`;
        });
        list.addEventListener('click', e => {
          const btn = e.target.closest('[data-dir]');
          if (btn && !btn.disabled) moveItem(list, btn.closest('li'), Number(btn.dataset.dir));
        });
        renumber(list);
      },
      answered: () => true,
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
        list.append(...initialOrder.get(list));
        renumber(list);
      },
    },
    tf: {
      hint: 'Верно или неверно',
      setup(q, name) {
        q.querySelectorAll('.quiz-tf').forEach((row, k) => {
          row.innerHTML = `<span class="quiz-tf-text">${row.innerHTML}</span>
            <span class="quiz-tf-btns">
              <label><input type="radio" name="${name}-${k}" value="true"><span>Верно</span></label>
              <label><input type="radio" name="${name}-${k}" value="false"><span>Неверно</span></label>
            </span>`;
        });
      },
      answered: q => [...q.querySelectorAll('.quiz-tf')].every(row => row.querySelector('input:checked')),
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
  };
  const typeOf = q => TYPES[q.dataset.type] || TYPES.single;

  quizzes.forEach((quiz, qi) => {
    const questions = [...quiz.querySelectorAll('.quiz-q')];
    const submit = quiz.querySelector('.quiz-submit');
    const pass = parseInt(quiz.dataset.pass || '80', 10);

    // Нумерация, подсказка к типу и уникальные name — чтобы не прописывать вручную
    questions.forEach((q, i) => {
      const type = typeOf(q);
      if (!q.querySelector('.quiz-num')) {
        const num = document.createElement('div');
        num.className = 'quiz-num';
        num.innerHTML = `Вопрос ${i + 1} из ${questions.length} <span class="quiz-hint">· ${type.hint}</span>`;
        q.prepend(num);
      }
      type.setup(q, `quiz-${qi}-q${i}`);
      const clear = () => q.classList.remove('is-missing');
      q.addEventListener('change', clear);
      q.addEventListener('input', clear);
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
      prev.innerHTML = `Ваш прошлый результат: <span class="badge${saved.passed ? ' badge--done' : ''}">${saved.score} из ${saved.total}${saved.passed ? ' · сдан' : ''}</span>`;
    }
    showPrev();

    const result = document.createElement('div');
    result.className = 'quiz-result';
    result.hidden = true;
    result.setAttribute('aria-live', 'polite');
    quiz.appendChild(result);

    function check() {
      const missing = questions.filter(q => !typeOf(q).answered(q));
      if (missing.length) {
        missing.forEach(q => {
          q.classList.remove('is-missing');
          void q.offsetWidth; // перезапуск анимации
          q.classList.add('is-missing');
        });
        missing[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }

      let score = 0;
      questions.forEach(q => {
        const ok = typeOf(q).grade(q);
        q.classList.toggle('is-right', ok);
        if (ok) score++;
      });

      const percent = Math.round(score / questions.length * 100);
      const passed = percent >= pass;
      quiz.classList.add('is-checked');
      submit.hidden = true;

      result.hidden = false;
      result.classList.toggle('is-passed', passed);
      result.innerHTML = `
        <div class="quiz-score">${score} из ${questions.length}</div>
        <div class="quiz-verdict">${percent === 100 ? 'Идеально! Тест сдан' : passed ? 'Отлично — тест сдан' : `Нужно ${pass}% правильных ответов. Повторите уроки модуля и попробуйте снова`}</div>
        <div class="quiz-actions" style="justify-content:center;margin-top:16px">
          <button class="btn btn--ghost quiz-retry" type="button">Пройти заново</button>
        </div>`;
      result.querySelector('.quiz-retry').addEventListener('click', reset);
      // Прокручиваем после раскрытия — иначе результат сдвинется во время прокрутки
      expand([...quiz.querySelectorAll('.quiz-explain')]).then(() => {
        if (quiz.classList.contains('is-checked')) result.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });

      if (I && slug) I.progress.saveQuiz(slug, score, questions.length, passed);
    }

    function reset() {
      quiz.getAnimations({ subtree: true }).forEach(a => a.cancel());
      showPrev();
      quiz.classList.remove('is-checked');
      questions.forEach(q => {
        q.classList.remove('is-right');
        typeOf(q).reset(q);
      });
      result.hidden = true;
      submit.hidden = false;
      questions[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    if (submit) submit.addEventListener('click', check);
  });
})();
