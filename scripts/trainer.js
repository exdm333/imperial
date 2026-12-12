// Тренажёр выдачи (pages/pickup_trainer.html): пошаговая симуляция работы у стойки.
// <div class="trainer" data-trainer></div> — всё остальное рисует скрипт.
//
// Сценарии — в SCENARIOS. order — заказ на экране «Турбо ПВЗ», steps — шаги по порядку:
//   type: 'choice' — выбрать действие: right ['вариант', 'почему'], wrong [['вариант', 'почему'], …]
//   type: 'cells'  — найти ячейку на стеллаже: grid — номера на полках, target — нужная.
//                    Поиск потеряшки: near — похожие номера; товар прячется в одной из них,
//                    заглянуть в остальные — не ошибка
//   type: 'scan'   — отсканировать товары заказа; extra — чужие товары, которые лежат в той же ячейке
//   note — что происходит, say — реплика клиента, reply — ваш ответ после верного шага,
//   done — пояснение после шага, then(order) — что меняется на экране, lesson — урок, где это разбирается.
// Лучший результат каждого сценария хранится в браузере (imperial-trainer).
(function () {
  const I = window.Imperial;
  const root = document.querySelector('[data-trainer]');
  if (!I || !root) return;

  const KEY = 'imperial-trainer';
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const esc = I.escapeHtml;

  const found = order => { order.found = true; };
  const finish = order => {
    order.items.forEach(item => { if (item.state === 'wait') item.state = 'scanned'; });
    order.done = true;
  };

  const SCENARIOS = [
    {
      id: 'basic', icon: 'package', title: 'Обычная выдача',
      description: 'Клиент с кодом, два товара, заказ оплачен онлайн',
      order: {
        cell: '233', pay: 'online',
        items: [
          { code: '4417', name: 'Чехол для телефона', pack: 'Конверт' },
          { code: '4418', name: 'Беспроводные наушники', pack: 'Коробка' },
        ],
      },
      steps: [
        {
          type: 'choice', lesson: 'work_shift',
          note: 'Вы собираете возвраты в тарник. В пункт заходит клиент.',
          ask: 'Что делаете?',
          right: ['Откладываю сборку, здороваюсь и прошу показать код заказа', 'Клиент в приоритете: сборка подождёт, а первые секунды он запомнит.'],
          wrong: [
            ['Сначала дособираю тарник — осталось два товара', 'Клиент в приоритете. Сборку откладывают и возвращаются к ней после выдачи.'],
            ['Молча киваю: закончу — тогда подойду', 'Поздоровайтесь сразу, даже если заняты: «Здравствуйте, минутку!» лучше, чем молчание. И отложите сборку — выдача важнее.'],
          ],
          reply: 'Здравствуйте! Покажите, пожалуйста, код заказа.',
        },
        {
          type: 'choice', lesson: 'turbo_overview',
          say: 'Здравствуйте! Вот код, в приложении.',
          ask: 'Клиент показывает штрихкод на экране телефона. Ваше действие?',
          right: ['Сканирую код клиента в разделе «Выдача заказов»', 'Заказ находят по коду: сканером или вводом вручную в строку поиска.'],
          wrong: [
            ['Спрашиваю фамилию и ищу заказ по ней', 'Заказы выдаются только по коду. По фамилии заказ может уйти чужому человеку.'],
            ['Иду к стеллажу: клиента помню, ячейку тоже', 'Сначала заказ открывают в Турбо ПВЗ по коду — система покажет ячейку и все товары. Память подводит.'],
          ],
          reply: 'Одну минуту, сейчас найду ваш заказ.',
          then: found,
        },
        {
          type: 'cells', lesson: 'lost_where',
          ask: 'Турбо ПВЗ показал ячейку. Найдите её на стеллаже.',
          grid: ['131', '132', '133', '134', '231', '232', '233', '234', '331', '332', '333', '334'], target: '233',
          done: 'Ячейка 233 — оба товара на месте.',
        },
        {
          type: 'scan', lesson: 'turbo_overview',
          ask: 'В ячейке два товара. Отсканируйте каждый — по одному.',
          done: 'Каждый товар из карточки выдачи сканируют по одному — так система знает, что именно выдано.',
        },
        {
          type: 'choice', lesson: 'clients',
          say: 'А можно я открою коробку с наушниками, посмотрю?',
          ask: 'Выдача ещё не завершена. Что ответите?',
          right: ['«Да, конечно, проверьте» — и жду, не завершая выдачу', 'Проверить товар — право клиента. Пока он проверяет, выдачу не завершают: он может отказаться.'],
          wrong: [
            ['«Сначала завершу выдачу, потом смотрите»', 'Наоборот: проверка — до завершения выдачи. Пока она не завершена, отказ оформляется прямо на месте.'],
            ['«Вскрывать на пункте нельзя, проверяйте дома»', 'Клиент вправе проверить товар прямо на пункте — до завершения выдачи.'],
          ],
          reply: 'Да, конечно, проверьте.',
        },
        {
          type: 'choice', lesson: 'turbo_overview',
          say: 'Всё в порядке, беру. Спасибо!',
          ask: 'Клиент убирает товары в сумку и собирается уходить. Что делаете?',
          right: ['Нажимаю «Завершить выдачу» и только потом прощаюсь', 'Клиент уходит только после того, как выдача завершена в системе.'],
          wrong: [
            ['Прощаюсь, а выдачу завершу позже — когда дособираю тарник', 'Клиент ушёл, а по системе товары ещё на пункте. Завершайте выдачу, пока он у стойки.'],
            ['Ничего: заказ оплачен онлайн, выдача закроется сама', 'Сама выдача не закроется. Её завершает сотрудник — каждый раз.'],
          ],
          reply: 'Готово! Хорошего дня!',
          then: finish,
        },
      ],
    },
    {
      id: 'payment', icon: 'undo', title: 'Оплата при получении и отказ',
      description: 'Три товара, примерка, отказ от одного и оплата на пункте',
      order: {
        cell: '118', pay: 'cod',
        items: [
          { code: '7302', name: 'Кроссовки, размер 42', pack: 'Коробка', price: 4290 },
          { code: '7303', name: 'Футболка', pack: 'Пакет', price: 1190 },
          { code: '7304', name: 'Рюкзак', pack: 'Пакет', price: 2290 },
        ],
      },
      steps: [
        {
          type: 'choice', lesson: 'clients',
          say: 'Добрый день! Заказ вот по этому коду.',
          ask: 'Клиент протягивает телефон с кодом. Что делаете?',
          right: ['Сканирую код и говорю: «Одну минуту, сейчас найду ваш заказ»', 'Заказ открывают по коду, а клиенту говорят, что происходит: «Одну минуту» вместо молчания или «Ждите».'],
          wrong: [
            ['Сканирую код и молча ухожу к стеллажам', 'По действиям верно, но клиент не понимает, что происходит. Скажите: «Одну минуту, сейчас найду ваш заказ».'],
            ['Прошу продиктовать номер телефона — так привычнее', 'Заказ находят по коду. По номеру телефона на слух он может уйти чужому человеку.'],
          ],
          reply: 'Одну минуту, сейчас найду ваш заказ.',
          then: found,
        },
        {
          type: 'cells', lesson: 'lost_where',
          ask: 'Заказ открыт. Найдите ячейку на стеллаже.',
          grid: ['18', '108', '113', '116', '117', '118', '119', '128', '181', '218', '318', '811'], target: '118',
          done: 'Ячейка 118. В ней три товара заказа — и ещё один пакет.',
        },
        {
          type: 'scan', lesson: 'turbo_overview',
          ask: 'В ячейке четыре предмета. Отсканируйте товары этого заказа — сверяйте номера с экраном.',
          extra: [{ code: '5120', pack: 'Пакет', why: 'Номера ···5120 нет в карточке выдачи — это не товар клиента. Сканируйте только то, что показывает Турбо ПВЗ.' }],
          done: 'Три товара отсканированы. Лишний пакет остался в ячейке: он не из этого заказа. После выдачи скажите о нём старшему — возможно, его уже ищут.',
        },
        {
          type: 'choice', lesson: 'clients',
          say: 'Кроссовки померил — малы. Их не возьму, остальное беру.',
          ask: 'Ваше действие?',
          right: ['Отмечаю отказ от кроссовок в Турбо ПВЗ и выдаю остальное', 'Отказ — решение клиента. Отметьте его в Турбо ПВЗ и выдайте только то, что клиент забирает.'],
          wrong: [
            ['Уговариваю: «Разносятся, все так берут»', 'Не уговаривайте и не спорьте — это решение клиента. Просто отметьте отказ в Турбо ПВЗ.'],
            ['Выдаю все три товара: пусть оформит возврат в приложении', 'Клиент отказался до завершения выдачи — отказ отмечают сразу, в Турбо ПВЗ, и выдают только то, что он забирает.'],
          ],
          reply: 'Хорошо, кроссовки убираю из выдачи.',
          then: order => { order.items[0].state = 'refused'; },
        },
        {
          type: 'choice', lesson: 'turbo_overview',
          note: 'К оплате остались футболка и рюкзак.',
          ask: 'Как проводите оплату?',
          right: ['Спрашиваю: «Можно проводить оплату?» — и жду, пока она завершится', 'При оплате при получении сначала спрашивают клиента, можно ли проводить оплату, и дожидаются её завершения.'],
          wrong: [
            ['Провожу сразу, не спрашивая: клиент же согласен забрать', 'Сначала спросите клиента, можно ли проводить оплату, — он должен быть к ней готов.'],
            ['Завершаю выдачу, а оплатит клиент потом', 'Порядок обратный: сначала оплата, потом завершение выдачи.'],
          ],
          reply: 'Можно проводить оплату?',
          then: order => { order.pay = 'paid'; },
        },
        {
          type: 'choice', lesson: 'turbo_overview',
          say: 'Да, проводите. Всё, прошла? Тогда я побежал!',
          ask: 'Оплата прошла, клиент уже у двери. Что делаете?',
          right: ['Завершаю выдачу в системе и только потом прощаюсь', 'Оплата — лишь один из шагов. Клиент уходит только после завершения выдачи в системе.'],
          wrong: [
            ['Отпускаю: оплата прошла — значит, всё готово', 'Оплата — лишь один из шагов. Без завершения выдачи товары по системе остаются на пункте.'],
            ['Отпускаю и иду убирать кроссовки, выдачу закрою после', 'Сначала завершите выдачу, пока клиент на пункте. Остальное — после.'],
          ],
          reply: 'Готово, выдача завершена. Ждём вас снова!',
          then: finish,
        },
        {
          type: 'choice', lesson: 'clients',
          note: 'Клиент ушёл. На стойке остались кроссовки, от которых он отказался.',
          ask: 'Куда их уберёте?',
          right: ['Сразу в ячейку для отправки — через сканер', 'Отказные товары сразу убирают в ячейку для отправки. Любое перемещение — только через сканер.'],
          wrong: [
            ['Оставлю на стойке до вечера — уберу, когда буду собирать возвраты', 'Не оставляйте отказные товары на столе: так они и теряются. Сразу в ячейку для отправки.'],
            ['Положу обратно в 118 руками — там их и найдут', 'Переложили руками, но не в системе — и товар уже не найти. Перемещение — только через сканер, и сразу в ячейку для отправки.'],
          ],
          then: order => { order.note = 'Кроссовки — в ячейке для отправки'; },
        },
      ],
    },
    {
      id: 'nocode', icon: 'smartphone', title: 'Клиент без кода',
      description: 'Нет интернета, заказ на другого человека и просьба выдать «по фамилии»',
      order: {
        cell: '47', pay: 'online',
        items: [{ code: '6630', name: 'Детский конструктор', pack: 'Коробка' }],
      },
      steps: [
        {
          type: 'choice', lesson: 'clients',
          say: 'Здравствуйте! У меня тут заказ, но приложение не открывается — интернета нет. Найдите по фамилии: Соколов.',
          ask: 'Что ответите?',
          right: ['Предлагаю подключиться к сети пункта или подождать: код — в приложении Ozon, раздел «Заказы»', 'Без кода заказ не выдают — но клиенту помогают его открыть: сеть пункта или немного подождать. Код — в приложении Ozon → «Заказы».'],
          wrong: [
            ['Ищу по фамилии: человек не виноват, что нет связи', 'По фамилии заказ не выдают — так он может уйти чужому человеку. Помогите клиенту открыть код.'],
            ['«Без кода не выдаём» — и возвращаюсь к своим делам', 'Правило верное, но клиент остался без помощи. Предложите решение: сеть пункта или подождать, пока приложение загрузится.'],
          ],
          reply: 'Заказ выдаём только по коду. Подключитесь к нашей сети — код будет в приложении, в разделе «Заказы».',
        },
        {
          type: 'choice', lesson: 'clients',
          say: 'Подключился. Только заказ оформлен на жену, а она на работе. Может, по её фамилии?',
          ask: 'Как поступите?',
          right: ['Предлагаю попросить жену переслать код получения — выдам по нему', 'Забрать заказ за другого человека можно, если есть код получения владельца. Его можно переслать.'],
          wrong: [
            ['Отказываю: заказ получает только тот, на кого он оформлен', 'Получить заказ за другого человека можно — по коду получения владельца заказа. Его можно переслать.'],
            ['Прошу назвать её фамилию и телефон — этого достаточно', 'Ни фамилия, ни телефон код не заменяют. Нужен код получения — жена может его переслать.'],
          ],
          reply: 'Попросите жену переслать вам код получения — по нему выдам.',
        },
        {
          type: 'choice', lesson: 'clients',
          say: 'Да что за формальности! Я вчера у вас был, вы меня видели. Я спешу!',
          ask: 'Клиент раздражён. Ваш ответ?',
          right: ['Спокойно: «Понимаю, что спешите. Код защищает ваш заказ от чужих рук — как только пришлют, выдам за минуту»', 'Не спорьте и не поддавайтесь давлению. Спокойно объясните, зачем нужен код, и скажите, что можете сделать прямо сейчас.'],
          wrong: [
            ['Уступаю: раз вчера приходил — выдаю без кода', '«Я вчера приходил» — не основание для выдачи. Без кода заказ может уйти чужому человеку.'],
            ['Резко: «Правила одни для всех, не задерживайте очередь»', 'Резкий тон превращает ситуацию в конфликт. Говорите спокойно и предложите решение.'],
          ],
          reply: 'Понимаю, что спешите. Как только пришлют код — выдам за минуту.',
        },
        {
          type: 'choice', lesson: 'clients',
          say: 'Вот, прислала. Держите.',
          ask: 'На экране телефона — код получения, который переслала владелица заказа. Что делаете?',
          right: ['Сканирую код и выдаю как обычный заказ', 'Выдавайте строго по коду, как обычный заказ, — неважно, кто его принёс.'],
          wrong: [
            ['Прошу позвонить жене по громкой связи — пусть подтвердит', 'Дополнительных подтверждений не нужно: есть код получения — выдаём как обычный заказ.'],
            ['Переписываю код в блокнот и иду искать по стеллажам', 'Код сканируют или вводят в Турбо ПВЗ — система сама покажет ячейку и товары.'],
          ],
          reply: 'Спасибо! Одну минуту, сейчас найду заказ.',
          then: found,
        },
        {
          type: 'cells', lesson: 'lost_where',
          ask: 'Заказ открыт. Найдите ячейку на стеллаже.',
          grid: ['4', '7', '37', '41', '44', '46', '47', '48', '57', '74', '147', '470'], target: '47',
          done: 'Ячейка 47 — конструктор на месте.',
        },
        {
          type: 'choice', lesson: 'turbo_overview',
          say: 'Давайте быстрее, я опаздываю!',
          ask: 'Товар у вас в руках. Как закончите выдачу?',
          right: ['Сканирую товар, завершаю выдачу — и только потом отдаю', 'Даже когда клиент торопит, порядок тот же: скан каждого товара, завершение выдачи — и только потом клиент уходит.'],
          wrong: [
            ['Отдаю сразу, а отсканирую, когда он уйдёт', 'Отдали без скана — для системы этого не было. Товар сканируют, пока он у вас в руках.'],
            ['Завершаю выдачу без сканирования — так быстрее', 'Без скана выдача не считается: каждый товар из карточки выдачи сканируют по одному.'],
          ],
          reply: 'Готово, выдача завершена. Хорошего дня!',
          then: finish,
        },
      ],
    },
    {
      id: 'lost', icon: 'search', title: 'Товара нет в ячейке',
      description: 'Заказ открыт, а ячейка пуста: ищем по алгоритму и не теряем клиента',
      order: {
        cell: '233', pay: 'online', found: true,
        items: [{ code: '9051', name: 'Электрический чайник', pack: 'Коробка' }],
      },
      steps: [
        {
          type: 'choice', lesson: 'clients',
          note: 'Заказ открыт по коду: ячейка 233, один товар. Вы подходите к стеллажу — ячейка пуста.',
          say: 'Ну что там? Долго ещё?',
          ask: 'Что скажете клиенту?',
          right: ['«Одну минуту, проверю ещё раз» — и ищу по порядку', 'Без паники: спокойная фраза даёт вам время, а клиент понимает, что им занимаются.'],
          wrong: [
            ['«Вашего заказа нет. Приходите завтра»', 'Рано сдаваться: товар почти никогда не исчезает с пункта. Сначала поиск по порядку — и только потом честный разговор.'],
            ['Ничего: молча ищу, пока не найду', 'Клиент не понимает, что происходит, и начинает нервничать. Скажите: «Одну минуту, проверю ещё раз».'],
          ],
          reply: 'Одну минуту, проверю ещё раз.',
        },
        {
          type: 'choice', lesson: 'lost_algorithm',
          ask: 'С чего начнёте поиск?',
          right: ['Проверю статус товара в «Поиске предметов»', 'Сначала — статус: товар может быть уже выдан, отправлен или числиться в другой ячейке. Тогда искать нужно совсем в другом месте.'],
          wrong: [
            ['Сразу напишу в ТПС: товар потерян', 'В ТПС сообщают, когда поиск не помог, — и пишут, что уже проверено. Сначала ищем.'],
            ['Переберу все ячейки подряд, начиная с первой', 'Перебор подряд — самый долгий путь. Поиск начинают со статуса товара, потом — похожие номера.'],
          ],
          then: order => { order.note = 'Поиск предметов: ···9051 на пункте, ячейка 233'; },
        },
        {
          type: 'cells', lesson: 'lost_where',
          ask: 'По системе товар на пункте, в ячейке 233. Проверьте ячейки, с которыми её могли перепутать, — найдите чайник.',
          grid: ['23', '33', '96', '133', '160', '232', '234', '323', '332', '333', '417', '508'],
          near: ['23', '33', '133', '232', '234', '323', '332', '333'],
          done: target => `Чайник нашёлся в ячейке ${target}: при раскладке перепутали похожий номер.`,
        },
        {
          type: 'choice', lesson: 'turbo_overview',
          ask: 'Чайник у вас в руках, клиент ждёт. Что дальше?',
          right: ['Сканирую товар, завершаю выдачу и извиняюсь за ожидание', 'Нашли — выдаём как обычно: скан, завершение выдачи. И пара тёплых слов за ожидание.'],
          wrong: [
            ['Отдаю без скана: и так долго искали', 'Отдали без скана — для системы этого не было. Порядок выдачи не меняется, даже если клиент заждался.'],
            ['Сначала кладу чайник в 233 «для порядка», потом иду к клиенту', 'Перекладывать руками нельзя: любое перемещение — только через сканер. К тому же клиент ждёт, а товар сейчас уйдёт к нему.'],
          ],
          reply: 'Нашёлся! Извините за ожидание. Хорошего дня!',
          then: finish,
        },
        {
          type: 'choice', lesson: 'lost_algorithm',
          note: 'А теперь представьте: товара нет ни в похожих ячейках, ни в соседних, ни в габарите, ни в архиве перевозок.',
          ask: 'Как поступите?',
          right: ['Честно говорю клиенту, беру контакт, зову старшего и сообщаю в ТПС', 'Не нашли — не молчите: честный разговор, контакт клиента, старший и сообщение в ТПС — номер товара, ячейка и что уже проверено.'],
          wrong: [
            ['Говорю, что заказ ещё в пути, — так спокойнее', 'Неверная информация хуже, чем честное «пока не нашли». Клиент вернётся — и уже с претензией.'],
            ['Прошу зайти завтра, а в ТПС напишу, если товар так и не найдётся', 'Молчать нельзя: в ТПС сообщают сразу — номер товара, ячейку и что уже проверено. И возьмите контакт клиента.'],
          ],
        },
      ],
    },
  ];

  // ---------- Общее ----------
  const plural = (n, forms) => {
    const a = n % 10, b = n % 100;
    return forms[a === 1 && b !== 11 ? 0 : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 1 : 2];
  };
  const money = n => n.toLocaleString('ru-RU') + ' ₽';
  const shuffle = list => {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  function loadBest() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      return saved && typeof saved === 'object' ? saved : {};
    } catch (e) { return {}; }
  }
  // Лучший результат — наименьшее число ошибок
  function saveBest(id, mistakes) {
    const best = loadBest();
    if (best[id] && best[id].mistakes <= mistakes) return;
    best[id] = { mistakes, at: Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(best)); } catch (e) { /* приватный режим */ }
  }

  let run = null; // текущее прохождение: сценарий, шаг, заказ на экране, ошибки
  const part = name => root.querySelector(`[data-t-${name}]`);
  const step = () => run.scenario.steps[run.index];
  const smooth = () => (reduceMotion.matches ? 'auto' : 'smooth');

  // ---------- Список сценариев ----------
  function showMenu() {
    run = null;
    const best = loadBest();
    const passed = SCENARIOS.filter(s => best[s.id]).length;
    root.innerHTML = `
      <div class="trainer-menu">
        <div class="trainer-menu-head">
          <b>Выберите сценарий</b>
          <span>${passed ? `Пройдено ${passed} из ${SCENARIOS.length}` : 'Ошибаться можно — каждый шаг объясняется'}</span>
        </div>
        <ul class="trainer-list">${SCENARIOS.map((s, i) => {
          const result = best[s.id];
          const badge = !result ? ''
            : result.mistakes ? `<span class="badge">Ошибок: ${result.mistakes}</span>`
            : `<span class="badge badge--done">${I.icon('check')} Без ошибок</span>`;
          return `
          <li style="--k:${i}"><button class="trainer-card" type="button" data-scenario="${s.id}">
            <span class="trainer-card-icon" aria-hidden="true">${I.icon(s.icon)}</span>
            <span class="trainer-card-text">
              <b>${esc(s.title)}</b><small>${esc(s.description)}</small>
              <span class="trainer-card-meta"><span class="badge">${s.steps.length} ${plural(s.steps.length, ['шаг', 'шага', 'шагов'])}</span>${badge}</span>
            </span>
            <span class="trainer-card-go" aria-hidden="true">${I.icon('arrow-right')}</span>
          </button></li>`;
        }).join('')}</ul>
      </div>`;
  }

  // ---------- Прохождение ----------
  function start(id) {
    const scenario = SCENARIOS.find(s => s.id === id);
    if (!scenario) return;
    run = {
      scenario, index: 0, mistakes: 0, clean: 0, missed: [], stepMissed: false, solved: false, screen: '',
      order: Object.assign({ found: false, done: false, note: '' }, scenario.order, {
        items: scenario.order.items.map(item => Object.assign({ state: 'wait' }, item)),
      }),
    };
    root.innerHTML = `
      <div class="trainer-play">
        <div class="trainer-head">
          <span class="trainer-head-icon" aria-hidden="true">${I.icon(scenario.icon)}</span>
          <div class="trainer-head-text"><b>${esc(scenario.title)}</b><small data-t-count></small></div>
          <span class="trainer-miss" data-t-miss></span>
          <button class="trainer-exit" type="button" data-act="exit" aria-label="Выйти из сценария">${I.icon('x')}</button>
          <div class="trainer-bar" aria-hidden="true"><span data-t-bar></span></div>
        </div>
        <div class="trainer-body">
          <div class="trainer-log" data-t-log aria-live="polite"></div>
          <div class="trainer-screen" role="group" aria-label="Экран Турбо ПВЗ">
            <div class="trainer-screen-bar" aria-hidden="true"><i></i><i></i><i></i><span>Турбо ПВЗ</span></div>
            <div class="trainer-screen-body" data-t-screen></div>
          </div>
        </div>
        <div class="trainer-task" data-t-task></div>
      </div>`;
    renderScreen();
    enterStep();
    reveal();
  }

  function renderHead() {
    const total = run.scenario.steps.length;
    part('count').textContent = `Шаг ${run.index + 1} из ${total}`;
    part('bar').style.setProperty('--p', (run.index + (run.solved ? 1 : 0)) / total);
    const miss = part('miss');
    miss.textContent = run.mistakes ? `${run.mistakes} ${plural(run.mistakes, ['ошибка', 'ошибки', 'ошибок'])}` : 'Без ошибок';
    miss.classList.toggle('is-miss', run.mistakes > 0);
  }

  // Экран «Турбо ПВЗ»: карточка выдачи. flash — подсветить, если что-то изменилось
  const ITEM_STATE = { wait: 'ждёт скана', scanned: 'отсканирован', refused: 'отказ' };

  function renderScreen(flash) {
    const order = run.order;
    const el = part('screen');
    let html;
    if (!order.found) {
      html = `<div class="trainer-screen-empty">${I.icon('barcode')}<b>Выдача заказов</b><span>Отсканируйте код клиента</span></div>`;
    } else {
      const taken = order.items.filter(item => item.state !== 'refused');
      const sum = taken.reduce((total, item) => total + (item.price || 0), 0);
      const pay = order.pay === 'online' ? 'Оплачено онлайн' : order.pay === 'paid' ? `Оплачено ${money(sum)}` : `При получении: ${money(sum)}`;
      html = `
        <div class="trainer-order">
          <div class="trainer-order-cell"><small>Ячейка</small><b>${order.cell}</b></div>
          <dl class="trainer-order-info">
            <div><dt>Товаров</dt><dd>${taken.length}</dd></div>
            <div><dt>Оплата</dt><dd${order.pay === 'cod' ? ' class="is-due"' : ''}>${pay}</dd></div>
          </dl>
        </div>
        <ul class="trainer-items">${order.items.map(item => `
          <li class="is-${item.state}"><code>···${item.code}</code><span>${esc(item.name)}</span><small>${ITEM_STATE[item.state]}</small></li>`).join('')}
        </ul>
        ${order.note ? `<p class="trainer-screen-note">${esc(order.note)}</p>` : ''}
        <div class="trainer-status${order.done ? ' is-done' : ''}">${order.done ? I.icon('check') + 'Выдача завершена' : 'Выдача не завершена'}</div>`;
    }
    if (html === run.screen) return;
    run.screen = html;
    el.innerHTML = html;
    if (!flash) return;
    el.classList.remove('is-updated');
    void el.offsetWidth; // перезапуск анимации
    el.classList.add('is-updated');
  }

  // Реплики: клиент, вы и «что происходит» (who: 'client' | 'me' | 'note')
  const WHO = { client: 'Клиент', me: 'Вы' };

  function say(who, text) {
    const log = part('log');
    const line = document.createElement('p');
    line.className = 'trainer-line trainer-line--' + who;
    line.innerHTML = (WHO[who] ? `<span class="trainer-who">${WHO[who]}</span>` : '') + esc(text);
    log.append(line);
    log.scrollTo({ top: log.scrollHeight, behavior: smooth() });
  }

  function enterStep() {
    const s = step();
    run.stepMissed = false;
    run.solved = false;
    if (s.note) say('note', s.note);
    if (s.say) say('client', s.say);
    // На телефоне рядом с заданием — то, что для него нужно: диалог или экран (styles/trainer.css)
    root.querySelector('.trainer-body').dataset.focus = s.type === 'choice' ? 'log' : 'screen';
    renderHead();
    renderTask();
  }

  function renderTask() {
    const s = step();
    let body;
    if (s.type === 'choice') {
      run.options = shuffle([{ text: s.right[0], why: s.right[1], ok: true }].concat(s.wrong.map(w => ({ text: w[0], why: w[1] }))));
      body = `<div class="trainer-options">${run.options.map((option, k) => `
        <button class="trainer-option" type="button" data-option="${k}"><span class="trainer-option-key" aria-hidden="true">${k + 1}</span><span>${esc(option.text)}</span></button>`).join('')}
      </div>`;
    } else if (s.type === 'cells') {
      // Потеряшка каждый раз прячется в другой похожей ячейке
      run.target = s.near ? s.near[Math.floor(Math.random() * s.near.length)] : s.target;
      body = `<div class="trainer-shelf">${s.grid.map(n => `
        <button class="trainer-cell" type="button" data-cell="${n}"><b>${n}</b><small></small></button>`).join('')}
      </div>`;
    } else {
      run.parcels = shuffle(run.order.items.filter(item => item.state === 'wait').concat(s.extra || []));
      body = `<div class="trainer-parcels">${run.parcels.map((parcel, k) => `
        <button class="trainer-parcel" type="button" data-parcel="${k}">
          <span class="trainer-parcel-icon" aria-hidden="true">${I.icon('package')}</span>
          <span class="trainer-parcel-text"><b>···${parcel.code}</b><small>${esc(parcel.pack)}</small></span>
          <span class="trainer-parcel-state">${I.icon('barcode')}<span>Сканировать</span></span>
        </button>`).join('')}
      </div>`;
    }
    const task = part('task');
    task.classList.remove('is-solved');
    task.innerHTML = `
      <p class="trainer-ask" tabindex="-1">${esc(s.ask)}</p>
      ${body}
      <div class="trainer-feedback" data-t-feedback role="status" hidden></div>
      <div class="trainer-next" data-t-next hidden></div>`;
  }

  // kind: 'right' | 'wrong' | 'hint'
  const FEEDBACK_ICON = { right: 'check', wrong: 'x-circle', hint: 'lightbulb' };

  function feedback(kind, text) {
    const el = part('feedback');
    el.className = 'trainer-feedback is-' + kind;
    el.innerHTML = `${I.icon(FEEDBACK_ICON[kind])}<span>${esc(text)}</span>`;
    el.hidden = false;
    el.style.animation = 'none';
    void el.offsetWidth; // перезапуск анимации
    el.style.animation = '';
  }

  // Что показать в разборе ошибок: вопрос, верное действие и почему
  function review() {
    const s = step();
    const base = { context: s.say || s.note || '', ask: s.ask, lesson: s.lesson };
    if (s.type === 'choice') return Object.assign(base, { right: s.right[0], why: s.right[1] });
    if (s.type === 'scan') return Object.assign(base, { right: 'Сканировать только товары из карточки выдачи', why: s.extra[0].why });
    return s.near
      ? Object.assign(base, { right: 'Похожие номера: ' + s.near.join(', '), why: 'Сначала проверяют ячейки с похожими номерами и соседние — а не всё подряд.' })
      : Object.assign(base, { right: 'Ячейка ' + s.target, why: 'Сверяйте номер ячейки целиком: похожие номера — частая причина потеряшек.' });
  }

  function miss(text) {
    run.mistakes++;
    if (!run.stepMissed) {
      run.stepMissed = true;
      run.missed.push(review());
    }
    feedback('wrong', text);
    renderHead();
  }

  function solve(text) {
    const s = step();
    run.solved = true;
    if (!run.stepMissed) run.clean++;
    if (s.then) s.then(run.order);
    if (s.reply) say('me', s.reply);
    renderScreen(true);
    renderHead();
    feedback('right', text);

    // Шаг решён — остальные кнопки больше не нажимаются
    const task = part('task');
    task.classList.add('is-solved');
    task.querySelectorAll('.trainer-option, .trainer-cell, .trainer-parcel').forEach(btn => { btn.disabled = true; });

    const last = run.index === run.scenario.steps.length - 1;
    const next = part('next');
    next.innerHTML = `<button class="btn btn--gold" type="button" data-act="next">${last ? 'К итогам' : 'Дальше'} <span class="icon icon--arrow-right arrow" aria-hidden="true"></span></button>`;
    next.hidden = false;
    next.firstElementChild.focus({ preventScroll: true });
    reveal();
  }

  function pickOption(btn) {
    const option = run.options[btn.dataset.option];
    btn.disabled = true;
    btn.classList.add(option.ok ? 'is-right' : 'is-wrong');
    if (option.ok) solve(option.why);
    else miss(option.why);
  }

  function pickCell(btn) {
    const s = step();
    const n = btn.dataset.cell;
    const label = btn.querySelector('small');
    btn.disabled = true;
    if (n === run.target) {
      btn.classList.add('is-right');
      label.innerHTML = I.icon('package');
      solve(typeof s.done === 'function' ? s.done(n) : s.done);
    } else if (s.near && s.near.includes(n)) {
      // Похожая ячейка, но товара в ней нет — это не ошибка, ищем дальше
      btn.classList.add('is-empty');
      label.textContent = 'пусто';
      feedback('hint', `В ячейке ${n} товара нет. Номер похожий — проверяйте дальше.`);
    } else {
      btn.classList.add('is-wrong');
      miss(s.near
        ? `Ячейка ${n} не похожа на ${run.order.cell} и не стоит рядом с ней. Наугад искать долго: сначала похожие номера и соседние ячейки.`
        : `Это ячейка ${n}, а на экране — ${s.target}. Сверяйте номер целиком: похожие номера — частая причина потеряшек.`);
    }
  }

  function pickParcel(btn) {
    const parcel = run.parcels[btn.dataset.parcel];
    const label = btn.querySelector('.trainer-parcel-state');
    btn.disabled = true;
    if (!run.order.items.includes(parcel)) {
      btn.classList.add('is-wrong');
      label.innerHTML = `${I.icon('x')}<span>Не из заказа</span>`;
      miss(parcel.why);
      return;
    }
    parcel.state = 'scanned';
    btn.classList.add('is-scanned');
    label.innerHTML = `${I.icon('check')}<span>Отсканирован</span>`;
    if (run.order.items.some(item => item.state === 'wait')) renderScreen(true);
    else solve(step().done);
  }

  function next() {
    if (!run || !run.solved) return;
    run.index++;
    if (run.index >= run.scenario.steps.length) {
      showResult();
      return;
    }
    enterStep();
    part('task').querySelector('.trainer-ask').focus({ preventScroll: true });
    reveal();
  }

  // Реплика клиента и задание должны быть на экране: под верхней панелью и над нижней (телефон)
  function reveal() {
    const topbar = document.querySelector('.topbar');
    const bottombar = document.querySelector('.bottombar');
    const top = topbar ? topbar.getBoundingClientRect().bottom : 0;
    // Нижняя панель телефона прячется при прокрутке вниз и возвращается при прокрутке вверх — место считаем с ней
    const bottom = innerHeight - (bottombar ? bottombar.offsetHeight : 0);
    const start = root.getBoundingClientRect().top;
    let delta;
    if (!run) {
      // Список сценариев и итоги — с начала блока
      if (start >= top && start <= top + (bottom - top) / 3) return;
      delta = start - top - 12;
    } else {
      const end = part('task').getBoundingClientRect().bottom;
      if (start >= top && end <= bottom) return;
      // Шапка сценария прилипает под верхней панелью — место считаем от неё.
      // Показываем как можно больше: диалог и экран целиком → только ближний к заданию блок → конец задания
      const limit = top + root.querySelector('.trainer-head').offsetHeight + 10;
      const from = [part('log'), part('screen').parentNode]
        .map(el => el.getBoundingClientRect().top).sort((a, b) => a - b)
        .find(y => end - y <= bottom - limit - 10);
      delta = from === undefined ? end - bottom + 10 : from - limit;
    }
    window.scrollBy({ top: delta, behavior: smooth() });
  }

  // ---------- Итоги ----------
  function showResult() {
    const { scenario, mistakes, clean, missed } = run;
    const following = SCENARIOS[SCENARIOS.indexOf(scenario) + 1];
    saveBest(scenario.id, mistakes);
    run = null;

    const reviewHtml = missed.map(m => {
      const lesson = I.lessons.find(l => l.slug === m.lesson);
      return `
        <li>
          ${m.context ? `<small>${esc(m.context)}</small>` : ''}
          <b>${esc(m.ask)}</b>
          <span class="trainer-review-right">${I.icon('check')}<span>${esc(m.right)}</span></span>
          <p>${esc(m.why)}</p>
          ${lesson ? `<a href="${I.url(lesson.slug)}">Урок «${esc(lesson.title)}» ${I.icon('arrow-right')}</a>` : ''}
        </li>`;
    }).join('');

    root.innerHTML = `
      <div class="trainer-result${mistakes ? '' : ' is-clean'}">
        <div class="trainer-result-icon" aria-hidden="true">${I.icon(mistakes ? 'target' : 'check')}</div>
        <p class="trainer-result-eyebrow">${esc(scenario.title)}</p>
        <p class="trainer-result-title" tabindex="-1">${mistakes ? 'Сценарий пройден' : 'Пройдено без ошибок!'}</p>
        <p class="trainer-result-text">${mistakes
          ? 'Ниже — шаги, на которых вы ошиблись. Разберите их и пройдите сценарий ещё раз.'
          : 'Так и работайте у стойки: спокойно, по шагам и через сканер.'}</p>
        <dl class="trainer-stats">
          <div><dt>Шагов</dt><dd>${scenario.steps.length}</dd></div>
          <div><dt>С первой попытки</dt><dd>${clean}</dd></div>
          <div><dt>Ошибок</dt><dd>${mistakes}</dd></div>
        </dl>
        ${reviewHtml ? `<div class="trainer-review"><b>Разбор ошибок</b><ul>${reviewHtml}</ul></div>` : ''}
        <div class="trainer-actions">
          ${following ? `<button class="btn btn--gold" type="button" data-scenario="${following.id}">Дальше: ${esc(following.title)} <span class="icon icon--arrow-right arrow" aria-hidden="true"></span></button>` : ''}
          <button class="btn ${following ? 'btn--ghost' : 'btn--gold'}" type="button" data-scenario="${scenario.id}">${I.icon('undo')} Пройти ещё раз</button>
          <button class="btn btn--ghost" type="button" data-act="menu">Все сценарии</button>
        </div>
      </div>`;
    if (I.decorateLocks) I.decorateLocks(root);
    root.querySelector('.trainer-result-title').focus({ preventScroll: true });
    reveal();
    if (!mistakes && I.confetti) setTimeout(I.confetti, 300);
  }

  // Выход посреди сценария — с подтверждением (текст — SITE.messages.trainerExit)
  function exit() {
    if (!run.index && !run.mistakes && !run.solved) {
      showMenu();
      reveal();
      return;
    }
    I.confirm(I.message('trainerExit')).then(ok => {
      if (!ok || !run) return;
      showMenu();
      reveal();
    });
  }

  // ---------- Нажатия ----------
  root.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    if (btn.dataset.scenario) start(btn.dataset.scenario);
    else if (btn.dataset.act === 'menu') { showMenu(); reveal(); }
    else if (btn.dataset.act === 'exit') exit();
    else if (btn.dataset.act === 'next') next();
    else if (!run || run.solved) return;
    else if (btn.dataset.option) pickOption(btn);
    else if (btn.dataset.cell) pickCell(btn);
    else if (btn.dataset.parcel) pickParcel(btn);
  });

  // Клавиши 1–9 — выбрать вариант ответа
  document.addEventListener('keydown', e => {
    if (!run || run.solved || e.ctrlKey || e.metaKey || e.altKey || !/^[1-9]$/.test(e.key)) return;
    if (e.target.closest('input, textarea, select, [contenteditable]') || document.querySelector('.dialog-backdrop')) return;
    const btn = root.querySelector(`[data-option="${e.key - 1}"]`);
    if (btn && !btn.disabled) btn.click();
  });

  showMenu();
})();
