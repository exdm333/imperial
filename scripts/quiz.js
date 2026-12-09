// Тесты. Разметка (см. pages/basics-test.html):
//   <div class="quiz" data-pass="80">
//     <div class="quiz-q" data-answer="2">            — номер правильного варианта, с 1
//       <p class="quiz-question">Вопрос?</p>
//       <label class="quiz-option"><input type="radio"> Вариант</label> …
//       <p class="quiz-explain">Пояснение после проверки</p>
//     </div>
//     <div class="quiz-actions"><button class="btn btn--gold quiz-submit">Проверить</button></div>
//   </div>
// data-pass — сколько процентов нужно для зачёта (по умолчанию 80).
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

  quizzes.forEach((quiz, qi) => {
    const questions = [...quiz.querySelectorAll('.quiz-q')];
    const submit = quiz.querySelector('.quiz-submit');
    const pass = parseInt(quiz.dataset.pass || '80', 10);

    // Нумерация и уникальные name у вариантов — чтобы не прописывать вручную
    questions.forEach((q, i) => {
      if (!q.querySelector('.quiz-num')) {
        const num = document.createElement('div');
        num.className = 'quiz-num';
        num.textContent = `Вопрос ${i + 1} из ${questions.length}`;
        q.prepend(num);
      }
      q.querySelectorAll('.quiz-option input').forEach(input => {
        input.type = 'radio';
        input.name = `quiz-${qi}-q${i}`;
      });
      q.addEventListener('change', () => q.classList.remove('is-missing'));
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
      const missing = questions.filter(q => !q.querySelector('input:checked'));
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
        const options = [...q.querySelectorAll('.quiz-option')];
        const answer = parseInt(q.dataset.answer, 10) - 1;
        options.forEach((opt, i) => {
          const checked = opt.querySelector('input').checked;
          opt.classList.toggle('is-correct', i === answer);
          opt.classList.toggle('is-wrong', checked && i !== answer);
          opt.querySelector('input').disabled = true;
        });
        if (options[answer] && options[answer].querySelector('input').checked) score++;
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
      quiz.querySelectorAll('.quiz-option').forEach(opt => {
        opt.classList.remove('is-correct', 'is-wrong');
        const input = opt.querySelector('input');
        input.checked = false;
        input.disabled = false;
      });
      result.hidden = true;
      submit.hidden = false;
      questions[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    if (submit) submit.addEventListener('click', check);
  });
})();
