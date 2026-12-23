// Мини-игры в тестах. Каждая даёт один балл за полностью верное решение.
(function () {
  const I = window.Imperial;
  // Порядок заданий фиксирован, а содержимое меняется при повторной попытке.
  const questions = [...document.querySelectorAll('.quiz .quiz-q[data-type="game"]')];
  const state = new WeakMap();

  function setup(q) {
    const mode = q.dataset.game;
    const chat = mode !== 'shelf' && mode !== 'audit';
    const rounds = window.accountProfile.games?.[questions.indexOf(q)];
    const root = document.createElement('div');
    root.className = 'game ' + (chat ? 'game-dialog' : 'game-' + mode);
    q.querySelector('.game')?.remove();
    const explanation = q.querySelector('.quiz-explain');
    if (explanation) explanation.before(root);
    else q.append(root);
    if (!rounds?.length) {
      state.delete(q);
      root.textContent = 'Мини-игра недоступна. Проверьте настройки задания.';
      return;
    }
    if (explanation && rounds[0].explain) explanation.textContent = rounds[0].explain;
    const groups = rounds.map(({ prompt, task, options: choices }, i) => {
      const options = choices.map(item => ({ ...item }));
      const group = document.createElement('fieldset');
      group.hidden = i > 0;
      const title = document.createElement('legend');
      title.textContent = chat ? `${i + 1} / 2 · ${prompt}` : prompt;
      group.append(title);
      if (task) {
        const board = document.createElement('strong');
        board.textContent = task;
        group.append(board);
      }
      const buttons = document.createElement('div');
      buttons.className = 'game-choices';
      buttons.dataset.slot = 'toggle-group';
      buttons.setAttribute('role', 'group');
      buttons.setAttribute('aria-label', prompt);
      const status = document.createElement('small');
      status.setAttribute('aria-live', 'polite');
      group.append(buttons, status);
      const selected = new Set();
      const limit = chat ? 1 : 2;
      function update() {
        options.forEach(item => item.btn.setAttribute('aria-pressed', selected.has(item)));
        status.textContent = chat ? '' : `Выбрано ${selected.size} из ${limit}. Повторное нажатие снимает выбор.`;
      }
      options.forEach(item => {
        const btn = document.createElement('button');
        btn.type = 'button';
        Object.assign(btn.dataset, { slot: 'toggle', variant: 'outline', size: 'default' });
        btn.textContent = item.label;
        item.btn = btn;
        buttons.append(btn);
        btn.addEventListener('click', () => {
          if (chat) selected.clear();
          if (selected.has(item)) selected.delete(item);
          else if (selected.size < limit) selected.add(item);
          else {
            status.textContent = 'Уже выбрано два. Снимите одну отметку, чтобы заменить её.';
            ImperialUI.motion.enter(status);
            return;
          }
          update();
          const next = groups[i + 1]?.group;
          if (next?.hidden) ImperialUI.motion.swap(next, () => { next.hidden = false; });
        });
      });
      update();
      root.append(group);
      return { group, options, selected, limit };
    });
    state.set(q, groups);
  }

  I.game = {
    hint: 'Мини-игра',
    setup, reset: setup,
    answered: q => state.has(q) && state.get(q).every(g => g.selected.size === g.limit),
    answer(q) {
      return state.get(q)?.flatMap(({ options, selected }, i) =>
        options.flatMap((item, j) => selected.has(item) ? [`${i}:${j}`] : [])
      ) ?? [];
    },
    grade(q) {
      if (!state.has(q)) return false;
      let ok = true;
      state.get(q).forEach(({ options, selected }) => {
        options.forEach(item => {
          const picked = selected.has(item);
          item.btn.disabled = true;
          if (item.right) item.btn.classList.add('is-correct');
          if (picked && !item.right) item.btn.classList.add('is-wrong');
          if (picked !== item.right) ok = false;
        });
      });
      return ok;
    },
  };
})();
