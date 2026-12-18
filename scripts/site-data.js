/* =========================================================
   СТРУКТУРА САЙТА — единственное место, где описаны страницы.
   Отсюда строятся: боковое меню, кнопки «назад / далее», главная,
   поиск, прогресс обучения и список файлов для работы без интернета.

   Новая страница:
     1. скопируйте pages/template.html → pages/<slug>.html
     2. добавьте строку { slug: '<slug>', title: '…', description: '…' } в нужный модуль
     3. для игрового урока добавьте сценарий в scripts/missions/ и подключите его по инструкции в README.md
   Порядок строк = порядок прохождения обучения.
   type: 'quiz' — страница с тестом (засчитывается после сдачи теста).
   icon (справочник) — имя иконки из styles/icons.css, например 'list-checks'.
   ========================================================= */
(function () {
  // Локальные настройки IMPERIAL. Время в формате ЧЧ:ММ.
  const shift = { arrival: '08:50', opening: '09:00', returns: '10:00' };

  globalThis.SITE = {
    shift,
    passPercent: 80,
    modules: [
      {
        id: 'introduction',
        title: 'Введение',
        description: 'Введение в обучение',
        lessons: [
          { slug: 'intro', minutes: 3, title: 'Знакомство с платформой', description: 'Как устроено обучение и с чего начать' },
        ],
      },
      {
        id: 'authorization',
        title: 'Вход в систему',
        description: 'Вход в Турбо ПВЗ',
        lessons: [
          { slug: 'turbo_auth', minutes: 3, title: 'Авторизация по Ozon ID', description: 'Как войти в Турбо ПВЗ'},
          { slug: 'turbo_sessions', minutes: 3, title: 'Сессии входа в систему', description: 'Все о сессиях' },
          { slug: 'auth-test', minutes: 9, title: 'Тест: вход в систему', type: 'quiz' }
        ]
      },
      {
        id: 'basics',
        title: 'Основы',
        description: 'Основы работы в IMPERIAL PVZ',
        lessons: [
          { slug: 'turbo_overview', minutes: 9, title: 'Знакомство с Турбо ПВЗ', description: 'Из чего состоит рабочий сайт и для чего нужен каждый раздел' },
          { slug: 'work_shift', minutes: 3, title: 'Рабочая смена', description: 'Правила нашего пункта: что сделать утром и перед закрытием' },
          { slug: 'clients', minutes: 6, title: 'Работа с клиентами', description: 'Стандарт обслуживания, сложные ситуации и как не допустить конфликта' },
          { slug: 'basics-test', minutes: 9, title: 'Тест: основы', type: 'quiz' },
        ],
      },
      {
        id: 'shift',
        title: 'Смена от и до',
        description: 'Как открыть пункт, держать ритм весь день и закрыть смену без хвостов',
        lessons: [
          { slug: 'shift_open', minutes: 6, title: 'Открытие смены', description: 'Первые минуты на пункте: что проверить до первого клиента' },
          { slug: 'shift_day', minutes: 5, title: 'Ритм дня', description: 'Приоритеты, пиковые часы и как дожить до вечера с силами' },
          { slug: 'shift_close', minutes: 5, title: 'Закрытие смены', description: 'Пять пунктов закрытия, отчёт в ТПС и передача смены' },
          { slug: 'shift-test', minutes: 9, title: 'Тест: смена от и до', type: 'quiz' },
        ],
      },
      {
        id: 'speed',
        title: 'Скорость и качество',
        description: 'Приёмы, которые делают работу быстрой — и при этом без ошибок',
        lessons: [
          { slug: 'speed_receiving', minutes: 6, title: 'Быстрая приёмка', description: 'Как принять поставку в ритме и ничего не перепутать' },
          { slug: 'speed_pickup', minutes: 6, title: 'Выдача за минуту', description: 'Где теряется время у стойки и как его вернуть' },
          { slug: 'speed_returns', minutes: 5, title: 'Возвраты и отправка без ошибок', description: 'Сверка с заявкой, признаки подмены и сбор отправки' },
          { slug: 'speed_order', minutes: 6, title: 'Порядок на складе', description: 'Склад, на котором любой товар находится с первого раза' },
          { slug: 'speed-test', minutes: 11, title: 'Тест: скорость и качество', type: 'quiz' },
        ],
      },
      {
        id: 'lost',
        title: 'Потеряшки',
        description: 'Где искать потерявшийся товар, как действовать по шагам и как не терять',
        lessons: [
          { slug: 'lost_where', minutes: 3, title: 'Где искать в первую очередь', description: 'Похожие номера ячеек, соседние ячейки и габарит' },
          { slug: 'lost_archive', minutes: 2, title: 'Архив перевозок', description: 'Как найти товар, перепутанный при приёмке «в обе руки»' },
          { slug: 'lost_algorithm', minutes: 3, title: 'Алгоритм поиска', description: 'Пошаговый порядок действий и дополнительные способы' },
          { slug: 'lost_client', minutes: 7, title: 'Потеряшка при клиенте', description: 'Клиент ждёт, а в ячейке пусто: что делать и что говорить' },
          { slug: 'lost_prevention', minutes: 6, title: 'Как не терять', description: 'Привычки, после которых потеряшек почти не бывает' },
          { slug: 'lost-test', minutes: 11, title: 'Тест: поиск потеряшек', type: 'quiz' },
        ],
      },
      {
        id: 'dialog',
        title: 'Диалог с клиентом',
        description: 'Как говорить, чтобы клиент уходил довольным — даже после отказа',
        lessons: [
          { slug: 'talk_basics', minutes: 7, title: 'Техника разговора', description: 'Слова, тон и структура диалога, которая работает всегда' },
          { slug: 'talk_types', minutes: 7, title: 'Разные клиенты — разный подход', description: 'Спешащий, сомневающийся, разговорчивый, пожилой и другие' },
          { slug: 'talk_refusal', minutes: 8, title: 'Как отказать и сохранить отношения', description: 'Формула вежливого отказа и разбор частых случаев' },
          { slug: 'talk-test', minutes: 9, title: 'Тест: диалог с клиентом', type: 'quiz' },
        ],
      },
      {
        id: 'conflict',
        title: 'Конфликты и агрессия',
        description: 'Как погасить конфликт, защитить себя и что сделать после',
        lessons: [
          { slug: 'conflict_deescalation', minutes: 7, title: 'Недовольный клиент', description: 'Лестница накала и приёмы, которые снижают градус' },
          { slug: 'conflict_aggression', minutes: 6, title: 'Агрессия и угрозы', description: 'Где заканчивается недовольство и начинается ваша безопасность' },
          { slug: 'conflict_after', minutes: 6, title: 'После конфликта', description: 'Что зафиксировать, кому сообщить и как прийти в себя' },
          { slug: 'conflict-test', minutes: 9, title: 'Тест: конфликты и агрессия', type: 'quiz' },
        ],
      },
      {
        id: 'stress',
        title: 'Стрессовые ситуации',
        description: 'Завал, сбой техники, ЧП — как действовать спокойно и по порядку',
        lessons: [
          { slug: 'stress_calm', minutes: 7, title: 'Спокойствие под давлением', description: 'Очередь, курьер и звонок одновременно: с чего начать' },
          { slug: 'stress_tech', minutes: 6, title: 'Техника подвела', description: 'Интернет, Турбо ПВЗ, сканер, принтер, свет: первая помощь и план Б' },
          { slug: 'stress_emergency', minutes: 7, title: 'ЧП на пункте', description: 'Ошибка в выдаче, недостача, кража, пожар — порядок действий' },
          { slug: 'stress-test', minutes: 9, title: 'Тест: стрессовые ситуации', type: 'quiz' },
        ],
      },
      {
        id: 'fines',
        title: 'Ответственность и штрафы',
        description: 'За что отвечает пункт, за что нет и как себя защитить',
        lessons: [
          { slug: 'fines_how', minutes: 5, title: 'Как устроена ответственность', description: 'Кто отвечает за товар и что служит доказательством' },
          { slug: 'fines_yes', minutes: 6, title: 'За что штрафуют', description: 'Четыре группы нарушений и как в них не попасть' },
          { slug: 'fines_no', minutes: 6, title: 'За что не штрафуют — и как себя защитить', description: 'Мифы о штрафах и защитные привычки' },
          { slug: 'fines-test', minutes: 9, title: 'Тест: ответственность и штрафы', type: 'quiz' },
        ],
      },
      {
        id: 'mastery',
        title: 'Мастерство',
        description: 'Привычки лучших сотрудников, работа в команде и итоговый экзамен',
        lessons: [
          { slug: 'pro_habits', minutes: 6, title: 'Привычки лучших сотрудников', description: 'Десять привычек, уровни роста и план на первые 30 дней' },
          { slug: 'pro_team', minutes: 7, title: 'Команда и ТПС', description: 'Как писать сообщения, передавать смену и учить новичков' },
          { slug: 'final-test', minutes: 18, title: 'Итоговый экзамен', type: 'quiz' },
        ],
      },
    ],

    // Справочник — не входит в обучение, открывается с главной и из меню
    reference: {
      title: 'Справочник',
      pages: [
        { slug: 'emergency', title: 'Что делать, если…', icon: 'siren', description: 'Шпаргалка на случай сбоя, ошибки и ЧП: первые действия' },
        { slug: 'phrasebook', title: 'Разговорник', icon: 'users', description: 'Готовые фразы для частых и трудных ситуаций с клиентами' },
        { slug: 'glossary', title: 'Словарь терминов', icon: 'dictionary', description: 'Термины и сокращения, которые встречаются в работе' },
        { slug: 'checklist', title: 'Чек-лист поиска', icon: 'list-checks', description: 'Где проверить пропавший товар' },
        { slug: 'shift_checklist', title: 'Чек-лист смены', icon: 'list-checks', description: 'Отметьте задачи на открытие, день и закрытие пункта' },
        { slug: 'faq', title: 'Частые вопросы', icon: 'help', description: 'Короткие ответы на вопросы новых сотрудников' },
      ],
    },

    tools: {
      title: 'Инструменты',
      pages: [
        { slug: 'pickup_trainer', title: 'Тренажёр выдачи', icon: 'target', description: 'Пошаговая симуляция работы у стойки: клиент, Турбо ПВЗ, ячейки и сканер' },
        { slug: 'barcode_generator', title: 'Штрихкоды и QR', icon: 'barcode', description: 'Code 128, Code 39, EAN, UPC-A, QR • печать, PNG и SVG' },
        { slug: 'salary_calculator', title: 'Калькулятор зарплаты', icon: 'calculator', description: 'Оплата за смену, неделю, месяц и год: часы, обязанности, график и НДФЛ' },
      ]
    },

    linkGroups: [
      {
        id: 'useful-links',
        title: 'Полезные ссылки',
        items: [
          {
            title: 'Турбо ПВЗ',
            url: 'https://turbo-pvz.ozon.ru'
          },
          {
            title: 'Ozon Универ',
            url: 'https://univer.ozon.ru'
          },
          {
            title: 'Канал ПВЗ в Telegram',
            url: 'https://t.me/ozonapvz'
          }
        ]
      }
    ],

    // Контакты в футере главной страницы. Пустой список — блок не показывается.
    // url необязателен: tel:+7…, https://t.me/… — строка станет ссылкой
    contacts: [
      // { title: 'Руководитель', text: 'Имя Фамилия, +7 900 000-00-00', url: 'tel:+79000000000' },
      // { title: 'Telegram', text: '@username', url: 'https://t.me/username' },
      // { title: 'Адрес ПВЗ', text: 'г. Город, ул. Улица, 1' },
    ],

    /* ---------- Уведомления сайта (scripts/notify.js) ----------
       Тексты всех уведомлений и окон подтверждения — меняйте здесь, код трогать не нужно.
       {next}, {lesson} — подстановки: сайт сам вставит название урока.
       type — цвет и значок: 'info' | 'success' | 'warning' | 'danger' | 'lock'
       icon — свой значок вместо стандартного (имя из styles/icons.css)
       confirm / cancel — подписи кнопок окна подтверждения, action — подпись кнопки в уведомлении */
    messages: {
      resetProgress: {
        title: 'Сбросить прогресс?',
        text: 'Пройденные уроки, результаты тестов и тренажёра, ФИО для сертификата, данные генератора кодов и расчёт зарплаты удалятся с этого устройства. Обучение начнётся с первого урока — отменить это нельзя.',
        confirm: 'Сбросить', cancel: 'Отмена', type: 'danger', icon: 'undo',
      },
      progressReset: { title: 'Прогресс сброшен', text: 'Можно начинать с первого урока.', type: 'success' },
      lessonDone: { title: 'Урок пройден', text: 'Открыт следующий: {next}', action: 'Дальше', type: 'success' },
      courseDone: { title: 'Обучение пройдено!', text: 'Все модули и тесты сданы. Сертификат уже ждёт вас.', action: 'Получить', type: 'success', icon: 'graduation' },
      certificateNameMissing: { title: 'Сначала впишите ФИО', text: 'Фамилия и имя появятся на сертификате.', type: 'warning' },
      certificateSaved: { title: 'ФИО сохранено', text: 'Сертификат готов к печати.', type: 'success' },
      lessonLocked: { title: '«{lesson}» пока закрыт', text: 'Уроки открываются по порядку. Сначала пройдите «{next}».', action: 'Перейти', type: 'lock' },
      trainerExit: { title: 'Выйти из сценария?', text: 'Прохождение не сохранится — в следующий раз сценарий начнётся с первого шага.', confirm: 'Выйти', cancel: 'Остаться', type: 'warning' },
      salaryCopied: { title: 'Расчёт скопирован', text: 'Вставьте его в сообщение или заметку.', type: 'success' },
      salaryCopyError: { title: 'Не получилось скопировать', text: 'Браузер запретил доступ к буферу обмена.', type: 'danger' },
      barcodePngError: { title: 'Не получилось сохранить PNG', text: 'Попробуйте скачать штрихкод в SVG.', type: 'danger' },
    },

    /* ---------- Калькулятор зарплаты (pages/salary_calculator.html, scripts/salary.js) ----------
       Оплата смены = ставка пункта ÷ shiftHours × отработанные часы × процент выполнения обязанностей.
       Процент выполнения = 100% минус percent каждой невыполненной обязанности.
       Неделя, месяц и год — оплата смены × среднее число смен по графику. */
    salary: {
      rate: 2500,           // ставка пункта за полную смену, ₽ — подставляется в калькулятор, сотрудник может вписать свою
      // Ставки на пунктах разные? Перечислите их — над полем появятся кнопки быстрого выбора:
      // points: [{ title: 'Ленина, 1', rate: 2500 }, { title: 'Мира, 5', rate: 2800 }],
      points: [],
      shiftHours: 12,       // длина полной смены, часов
      shiftStart: shift.opening,  // начало смены — для расчёта часов «с … до …»
      tax: 13,              // условная ставка для примера расчёта, %
      // Обязанности смены. percent — сколько процентов оплаты смены снимается, если пункт не выполнен.
      // id — любое уникальное слово латиницей, hint — пояснение под названием (необязательно)
      duties: [
        { id: 'arrive',  title: `Приход до ${shift.arrival}`, hint: 'К этому времени вы уже на месте, а не у двери', percent: 10 },
        { id: 'returns', title: `Сбор возвратов до ${shift.returns}`, hint: 'Ночные возвраты из раздела «Отправка» собраны', percent: 10 },
        { id: 'boxes',   title: 'Коробки порезаны', hint: 'Разрезаны, сложены и вынесены', percent: 5 },
        { id: 'clean',   title: 'Пункт чистый', hint: 'Зона выдачи, стол и склад убраны, мусор вынесен', percent: 5 },
        { id: 'tares',   title: 'Пустые тарники в перевозке не висят', hint: 'Каждая тара заполнена и закрыта либо удалена', percent: 5 },
        { id: 'report',  title: 'Отчёт в ТПС отправлен', hint: 'Потеряшки, расхождения и необычные ситуации за смену', percent: 5 },
      ],
      // Готовые графики: work — рабочих дней подряд, rest — выходных подряд.
      // «Свой цикл», «Дни недели» и «Смен в месяц» калькулятор добавляет сам
      schedules: [
        { id: '2-2', title: '2/2', work: 2, rest: 2 },
        { id: '5-2', title: '5/2', work: 5, rest: 2 },
        { id: '3-3', title: '3/3', work: 3, rest: 3 },
        { id: '6-1', title: '6/1', work: 6, rest: 1 },
      ],
    },

    /* ---------- Сертификат (pages/certificate.html, scripts/certificate.js) ----------
       Открывается, когда пройдены все уроки и сданы все тесты. ФИО сотрудник вписывает сам.
       Тексты на сертификате и похвала после прохождения — здесь. */
    certificate: {
      slug: 'certificate',
      title: 'Сертификат',
      academy: 'IMPERIAL ACADEMY',
      program: 'Обучение сотрудников пунктов выдачи IMPERIAL PVZ',
      issuer: 'IMPERIAL PVZ',
      signer: 'Руководитель ПВЗ',   // подпись внизу сертификата
      // Похвала: выбирается по среднему баллу тестов (лучшие попытки). {score} — балл, {name} — имя
      praise: [
        { from: 95, title: 'Блестяще, {name}!', text: 'Вы прошли обучение почти без ошибок. Такой результат — редкость: вы готовы к самостоятельной работе на пункте.' },
        { from: 85, title: 'Отличная работа, {name}!', text: 'Итоговый балл — {score}%. Вы уверенно разобрались во всех модулях — осталось закрепить знания на практике.' },
        { from: 0,  title: 'Поздравляем, {name}!', text: 'Все модули пройдены и все тесты сданы. Не стесняйтесь возвращаться к урокам и справочнику — они всегда под рукой.' },
      ],
    },

    /* ---------- Объявления ----------
       Свои сообщения для всех сотрудников: показываются уведомлением при входе на сайт,
       пока сотрудник его не закроет (у каждого — один раз). Чтобы показать снова — поменяйте id.
         id     — любое уникальное слово латиницей
         until  — до какой даты показывать (включительно), необязательно: '2026-12-31'
         pages  — 'all' (все страницы, по умолчанию) или 'home' (только главная)
         link   — кнопка в уведомлении, необязательно: { label: 'Открыть', href: 'pages/work_shift.html' }
                  (адрес — от корня сайта) */
    announcements: [
      // {
      //   id: 'new-schedule-2026-12',
      //   title: 'Новый график с понедельника',
      //   text: 'Смена начинается в 8:30. Подробности — у старшего смены.',
      //   type: 'warning',
      //   until: '2026-12-31',
      //   pages: 'all',
      //   link: { label: 'Рабочая смена', href: 'pages/work_shift.html' },
      // },
    ],
  };
})();
