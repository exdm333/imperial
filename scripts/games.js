// Мини-игры в тестах. Каждая даёт один балл за полностью верное решение.
// Числа вымышленные. В диалогах первый ответ в исходных данных верный.
(function () {
  const I = window.Imperial;
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const number = () => String(100000 + Math.floor(Math.random() * 900000));
  function changeDigit(code, index) {
    const digit = (Number(code[index]) + 1 + Math.floor(Math.random() * 9)) % 10;
    return code.slice(0, index) + digit + code.slice(index + 1);
  }

  function shelf() {
    const code = number();
    const cell = number().slice(0, 3);
    const targets = [code, changeDigit(code, 1)];
    const labels = targets.flatMap(t => [t, changeDigit(t, 3), changeDigit(t, 5)]);
    return {
      prompt: `Ячейка ${cell}. Найдите обе посылки из задания.`,
      task: targets.join('   •   '),
      options: I.shuffle(labels).map(label => ({ label, right: targets.includes(label) })),
      explain: `Нужны ${targets.join(' и ')}. Даже в одной ячейке сверяйте весь номер каждой посылки. На смене подтвердите выбор сканером.`,
    };
  }

  function audit() {
    const wrong = new Set(I.shuffle([0, 1, 2, 3, 4]).slice(0, 2));
    const options = Array.from({ length: 5 }, (_, i) => {
      const id = number();
      const actual = wrong.has(i) ? changeDigit(id, pick([0, 1, 2, 3, 4, 5])) : id;
      return { label: `${id}   ↔   ${actual}`, right: wrong.has(i) };
    });
    return {
      prompt: 'Сверка отправки. Отметьте две строки с расхождениями.',
      task: 'В системе   ↔   На упаковке',
      options,
      explain: `Не совпадают строки ${[...wrong].sort().map(i => i + 1).join(' и ')}. Отложите эти товары и перепроверьте их до упаковки.`,
    };
  }

  const scenes = {
    access: [
      ['Вам пришёл код входа, хотя вы ещё не начинали смену.', 'Не вводить код и проверить активные сеансы', 'Запросить второй код для сравнения', 'Подтвердить вход и завершить сеанс'],
      ['Коллега сообщает, что в списке остался ваш вход на старом ПК.', 'Открыть свой профиль и завершить тот сеанс', 'Закрыть текущую вкладку на своём телефоне', 'Выйти из приложения на личном телефоне'],
      ['Утром на компьютере открыт рабочий профиль сменщика.', 'Выйти из профиля и войти под своим Ozon ID', 'Сменить только адрес пункта в меню', 'Открыть в новой вкладке раздел выдачи'],
    ],
    service: [
      ['«Заберу и второй пакет. Вот его фото, он точно мой».', '«Давайте сверим, какие товары есть в вашей выдаче».', '«Подскажите, что внутри второго пакета?»', '«Сейчас сравню фамилию на этикетке с вашей».'],
      ['«Мне обещали доставку сегодня. Сколько ещё ждать?» Статус пока не проверен.', '«Сейчас посмотрю статус и скажу, что известно».', '«Обычно привозят вечером. Загляните перед закрытием».', '«Уточню у следующего курьера, он должен знать».'],
      ['«Вы уже пять минут ищете заказ!» Короткий поиск не дал результата.', '«Пока не нашёл. Подключу старшего и уточню дальнейшие шаги».', '«Проверю ещё раз, через минуту точно принесу».', '«Раз на полке нет, его ещё не привезли».'],
      ['«Покажите на камере, кто брал мой заказ!»', '«Зафиксирую время и передам запрос ответственному».', '«Покажу только фрагмент с вашей посылкой».', '«Отправлю кадр, когда остальные уйдут из кадра».'],
    ],
    incident: [
      ['В зале появился запах дыма и видно задымление. Какое действие первое?', 'Предупредить людей, выйти и вызвать 112 из безопасного места', 'Позвонить руководителю и согласовать эвакуацию', 'Найти источник дыма и определить масштаб возгорания'],
      ['После сбоя неизвестно, завершилась ли выдача. Клиент у стойки.', 'Проверить статус операции перед повтором', 'Повторить последний шаг и затем сверить историю', 'Открыть новую выдачу и сверить состав заказа'],
      ['Посетитель угрожает ударить и движется к вам.', 'Отойти в безопасное место и вызвать помощь по 112', 'Подойти к двери, чтобы проводить его наружу', 'Остаться у стойки и зафиксировать угрозу на видео'],
    ],
  };

  function setup(q) {
    const mode = q.dataset.game;
    const chat = mode !== 'shelf' && mode !== 'audit';
    const rounds = chat ? I.shuffle(scenes[mode]).slice(0, 2).map(([prompt, right, ...rest]) => ({
      prompt, options: I.shuffle([right, ...rest]).map(label => ({ label, right: label === right })),
    })) : [mode === 'shelf' ? shelf() : audit()];
    const root = document.createElement('div');
    root.className = 'game ' + (chat ? 'game-dialog' : 'game-' + mode);
    const explanation = q.querySelector('.quiz-explain');
    if (rounds[0].explain) explanation.textContent = rounds[0].explain;
    const groups = rounds.map(({ prompt, task, options }, i) => {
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
    q.querySelector('.game')?.remove();
    explanation.before(root);
    state.set(q, groups);
  }

  const state = new WeakMap();
  I.game = {
    hint: 'Мини-игра',
    setup, reset: setup,
    answered: q => state.get(q).every(g => g.selected.size === g.limit),
    grade(q) {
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
