"""Build the randomized rounds for one quiz attempt, in document order."""

import random

from bs4 import BeautifulSoup, ParserRejectedMarkup

# In each dialogue the first reply is correct, before shuffling.
SCENES = {
    "access": [
        [
            "Вам пришёл код входа, хотя вы ещё не начинали смену.",
            "Не вводить код и проверить активные сеансы",
            "Запросить второй код для сравнения",
            "Подтвердить вход и завершить сеанс",
        ],
        [
            "Коллега сообщает, что в списке остался ваш вход на старом ПК.",
            "Открыть свой профиль и завершить тот сеанс",
            "Закрыть текущую вкладку на своём телефоне",
            "Выйти из приложения на личном телефоне",
        ],
        [
            "Утром на компьютере открыт рабочий профиль сменщика.",
            "Выйти из профиля и войти под своим Ozon ID",
            "Сменить только адрес пункта в меню",
            "Открыть в новой вкладке раздел выдачи",
        ],
    ],
    "service": [
        [
            "«Заберу и второй пакет. Вот его фото, он точно мой».",
            "«Давайте сверим, какие товары есть в вашей выдаче».",
            "«Подскажите, что внутри второго пакета?»",
            "«Сейчас сравню фамилию на этикетке с вашей».",
        ],
        [
            "«Мне обещали доставку сегодня. Сколько ещё ждать?» Статус пока не проверен.",
            "«Сейчас посмотрю статус и скажу, что известно».",
            "«Обычно привозят вечером. Загляните перед закрытием».",
            "«Уточню у следующего курьера, он должен знать».",
        ],
        [
            "«Вы уже пять минут ищете заказ!» Короткий поиск не дал результата.",
            "«Пока не нашёл. Подключу старшего и уточню дальнейшие шаги».",
            "«Проверю ещё раз, через минуту точно принесу».",
            "«Раз на полке нет, его ещё не привезли».",
        ],
        [
            "«Покажите на камере, кто брал мой заказ!»",
            "«Зафиксирую время и передам запрос ответственному».",
            "«Покажу только фрагмент с вашей посылкой».",
            "«Отправлю кадр, когда остальные уйдут из кадра».",
        ],
    ],
    "incident": [
        [
            "В зале появился запах дыма и видно задымление. Какое действие первое?",
            "Предупредить людей, выйти и вызвать 112 из безопасного места",
            "Позвонить руководителю и согласовать эвакуацию",
            "Найти источник дыма и определить масштаб возгорания",
        ],
        [
            "После сбоя неизвестно, завершилась ли выдача. Клиент у стойки.",
            "Проверить статус операции перед повтором",
            "Повторить последний шаг и затем сверить историю",
            "Открыть новую выдачу и сверить состав заказа",
        ],
        [
            "Посетитель угрожает ударить и движется к вам.",
            "Отойти в безопасное место и вызвать помощь по 112",
            "Подойти к двери, чтобы проводить его наружу",
            "Остаться у стойки и зафиксировать угрозу на видео",
        ],
    ],
}


def _change_digit(code: str, index: int) -> str:
    digit = (int(code[index]) + random.randint(1, 9)) % 10
    return code[:index] + str(digit) + code[index + 1 :]


def _options(labels: list[str], correct: list[str]) -> list[dict]:
    random.shuffle(labels)
    return [{"label": label, "right": label in correct} for label in labels]


def _shelf() -> dict:
    code = str(random.randint(100000, 999999))
    cell = random.randint(100, 999)
    targets = [code, _change_digit(code, 1)]
    labels = [label for t in targets for label in (t, _change_digit(t, 3), _change_digit(t, 5))]
    return {
        "prompt": f"Ячейка {cell}. Найдите обе посылки из задания.",
        "task": "   •   ".join(targets),
        "options": _options(labels, targets),
        "explain": f"Нужны {' и '.join(targets)}. Даже в одной ячейке сверяйте весь номер каждой посылки. На смене подтвердите выбор сканером.",
    }


def _audit() -> dict:
    wrong = sorted(random.sample(range(1, 6), 2))
    options = []
    for row in range(1, 6):
        code = str(random.randint(100000, 999999))
        actual = _change_digit(code, random.randrange(6)) if row in wrong else code
        options.append({"label": f"{code}   ↔   {actual}", "right": row in wrong})
    return {
        "prompt": "Сверка отправки. Отметьте две строки с расхождениями.",
        "task": "В системе   ↔   На упаковке",
        "options": options,
        "explain": f"Не совпадают строки {wrong[0]} и {wrong[1]}. Отложите эти товары и перепроверьте их до упаковки.",
    }


def _rounds(mode: str | None) -> list[dict]:
    if mode == "shelf":
        return [_shelf()]
    if mode == "audit":
        return [_audit()]
    if mode in SCENES:
        return [
            {"prompt": prompt, "options": _options(replies, [replies[0]])}
            for prompt, *replies in random.sample(SCENES[mode], 2)
        ]
    # Keep an unfinished question's slot so subsequent games stay aligned.
    return []


def generate(html: str) -> list:
    if "quiz-q" not in html:
        return []
    try:
        page = BeautifulSoup(html, "html.parser")
    except ParserRejectedMarkup:
        return []
    return [_rounds(q.get("data-game")) for q in page.select('.quiz .quiz-q[data-type="game"]')]


def solutions(games: list) -> list[list[str]]:
    return [
        [
            f"{i}:{j}"
            for i, group in enumerate(game)
            for j, choice in enumerate(group["options"])
            if choice["right"]
        ]
        for game in games
    ]
