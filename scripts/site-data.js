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
        id: 'basics',
        title: 'Основы',
        description: 'Основы работы в IMPERIAL PVZ',
        lessons: [
          { slug: 'turbo_overview', title: 'Знакомство с Турбо ПВЗ', description: '[Короткое описание урока]' },
          { slug: 'turbo', title: '[Архив перевозок в Турбо ПВЗ]', description: '[Короткое описание урока]' },
          { slug: 'where', title: '[Где прячутся потеряшки]', description: '[Короткое описание урока]' },
          { slug: 'hacks', title: '[Фишки опытных сотрудников]', description: '[Короткое описание урока]' },
          { slug: 'search-test', title: 'Тест: поиск', type: 'quiz' },
        ],
      },
      {
        id: 'prevention',
        title: '[Профилактика]',
        description: '[Как работать, чтобы посылки не терялись]',
        lessons: [
          { slug: 'acceptance', title: '[Приёмка]', description: '[Короткое описание урока]' },
          { slug: 'placement', title: '[Размещение]', description: '[Короткое описание урока]' },
          { slug: 'handout', title: '[Выдача]', description: '[Короткое описание урока]' },
          { slug: 'shift', title: '[Передача смены]', description: '[Короткое описание урока]' },
          { slug: 'prevention-test', title: 'Тест: профилактика', type: 'quiz' },
        ],
      },
      {
        id: 'notfound',
        title: '[Если не нашли]',
        description: '[Что делать, когда посылку найти не удалось]',
        lessons: [
          { slug: 'notfound', title: '[Порядок действий]', description: '[Короткое описание урока]' },
        ],
      },
    ],

    // Справочник — не входит в обучение, открывается с главной и из меню
    reference: {
      title: 'Справочник',
      pages: [
        { slug: 'checklist', title: 'Чек-лист поиска', icon: 'list-checks', description: '[Отмечайте пункты по ходу поиска]' },
        { slug: 'glossary', title: 'Словарь терминов', icon: 'dictionary', description: '[Термины и сокращения]' },
        { slug: 'faq', title: 'Частые вопросы', icon: 'help', description: '[Ответы на частые вопросы]' },
      ],
    },
  };
})();
