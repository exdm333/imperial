/* =========================================================
   СТРУКТУРА САЙТА — единственное место, где описаны страницы.
   Отсюда строятся: боковое меню, кнопки «назад / далее», главная,
   поиск, прогресс обучения и список файлов для работы без интернета.

   Новая страница:
     1. скопируйте pages/template.html → pages/<slug>.html
     2. добавьте строку { slug: '<slug>', title: '…', description: '…' } в нужный модуль
   Порядок строк = порядок прохождения обучения.
   type: 'quiz' — страница с тестом (засчитывается после сдачи, а не после прочтения).
   icon (справочник) — имя иконки из styles/icons.css, например 'list-checks'.
   ========================================================= */
(function () {
  globalThis.SITE = {
    modules: [
      {
        id: 'introduction',
        title: 'Введение',
        description: 'Введение в обучение',
        lessons: [
          { slug: 'intro', title: 'Знакомство с платформой', description: 'Как устроено обучение и с чего начать' },
        ],
      },
      {
        id: 'authorization',
        title: 'Вход в систему',
        description: 'Вход в Турбо ПВЗ',
        lessons: [
          { slug: 'turbo_auth', title: 'Авторизация по Ozon ID', description: 'Как войти в Турбо ПВЗ'},
          { slug: 'turbo_sessions', title: 'Сессии входа в систему', description: 'Все о сессиях' },
          { slug: 'auth-test', title: 'Тест: вход в систему', type: 'quiz' }
        ]
      },
      {
        id: 'basics',
        title: 'Основы',
        description: 'Основы работы в IMPERIAL PVZ',
        lessons: [
          { slug: 'turbo_overview', title: 'Знакомство с Турбо ПВЗ', description: 'Из чего состоит рабочий сайт и для чего нужен каждый раздел' },
          { slug: 'work_shift', title: 'Рабочая смена', description: 'Правила нашего пункта: что сделать утром и перед закрытием' },
          { slug: 'clients', title: 'Работа с клиентами', description: 'Стандарт обслуживания, сложные ситуации и как не допустить конфликта' },
          { slug: 'basics-test', title: 'Тест: основы', type: 'quiz' },
        ],
      },
      {
        id: 'lost',
        title: 'Потеряшки',
        description: 'Где искать потерявшийся товар и как действовать по шагам',
        lessons: [
          { slug: 'lost_where', title: 'Где искать в первую очередь', description: 'Похожие номера ячеек, соседние ячейки и габарит' },
          { slug: 'lost_archive', title: 'Архив перевозок', description: 'Как найти товар, перепутанный при приёмке «в обе руки»' },
          { slug: 'lost_algorithm', title: 'Алгоритм поиска', description: 'Пошаговый порядок действий и дополнительные способы' },
          { slug: 'lost-test', title: 'Тест: поиск потеряшек', type: 'quiz' },
        ],
      },
    ],

    // Справочник — не входит в обучение, открывается с главной и из меню
    reference: {
      title: 'Справочник',
      pages: [
        { slug: 'checklist', title: 'Чек-лист поиска', icon: 'list-checks', description: 'Отмечайте пункты по ходу поиска потеряшки' },
        { slug: 'glossary', title: 'Словарь терминов', icon: 'dictionary', description: 'Термины и сокращения, которые встречаются в работе' },
        { slug: 'faq', title: 'Частые вопросы', icon: 'help', description: 'Короткие ответы на вопросы новых сотрудников' },
      ],
    },

    tools: {
      title: 'Инструменты',
      pages: [
        { slug: 'barcode_generator', title: 'Генератор ШК', icon: 'barcode', description: 'Штрихкоды Code 128 и EAN-13: печать и скачивание в PNG / SVG' }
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
            title: 'Ozon универ',
            url: 'https://univer.ozon.ru'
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
        text: 'Пройденные уроки и результаты тестов на этом устройстве удалятся. Обучение начнётся с первого урока — отменить это нельзя.',
        confirm: 'Сбросить', cancel: 'Отмена', type: 'danger', icon: 'undo',
      },
      progressReset: { title: 'Прогресс сброшен', text: 'Можно начинать с первого урока.', type: 'success' },
      lessonDone: { title: 'Урок пройден', text: 'Открыт следующий: {next}', action: 'Дальше', type: 'success' },
      courseDone: { title: 'Обучение пройдено!', text: 'Все модули и тесты сданы. Так держать!', type: 'success', icon: 'graduation' },
      lessonLocked: { title: '«{lesson}» пока закрыт', text: 'Уроки открываются по порядку. Сначала пройдите «{next}».', action: 'Перейти', type: 'lock' },
      barcodePngError: { title: 'Не получилось сохранить PNG', text: 'Попробуйте скачать штрихкод в SVG.', type: 'danger' },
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
