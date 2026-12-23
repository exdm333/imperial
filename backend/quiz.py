"""Grade submitted answers against the published course and the issued mini-games."""

import re
from collections import Counter

from bs4 import BeautifulSoup, ParserRejectedMarkup
from fastapi import HTTPException


def _require(valid):
    if not valid:
        raise ValueError


def _input(value, kind):
    # Keep the accepted variants in sync with FORMATS in scripts/quiz.js.
    if kind == "time":
        value = re.sub(r"[^0-9]", "", value)
    if kind in ("number", "time"):
        return re.sub(r"^0+(?=[0-9])", "", value)
    if kind == "text":
        return " ".join(value.lower().replace("ё", "е").split())
    return re.sub(r"[.,-]", ":", "".join(value.lower().split()))


def _correct(q, answer, catalog, games):
    kind = q.get("data-type") or "single"
    if kind in ("single", "multi", "pick"):
        if kind == "pick":
            items = q.select(".quiz-pick > span")
            expected = [str(i) for i, item in enumerate(items, 1) if "data-wrong" in item.attrs]
        else:
            items = q.select(".quiz-option")
            expected = [part.strip() for part in q["data-answer"].split(",")]
        choices = {str(i + 1) for i in range(len(items))}
        for selected in (expected, answer):
            _require(selected and len(set(selected)) == len(selected) and set(selected) <= choices)
            _require(kind != "single" or len(selected) == 1)
        return set(expected) == set(answer)

    if kind in ("order", "match"):
        rows = q.select(f".quiz-{kind} > li")
        indices = [str(i + 1) for i in range(len(rows))]
        _require(len(answer) == len(rows) and set(answer) == set(indices))
        if kind == "match":
            return answer == indices
        positions = [row["data-pos"] for row in rows]
        _require(set(positions) == set(indices))
        return [positions[int(i) - 1] for i in answer] == indices

    if kind == "input":
        _require(len(answer) == 1)
        fmt = q.get("data-format")
        shift = q.get("data-answer-shift")
        expected = catalog["shift"][shift] if shift else q["data-answer"]
        return _input(answer[0], fmt) in {_input(value, fmt) for value in expected.split("|")}

    if kind == "range":
        _require(len(answer) == 1)
        bounds = q["data-answer"].split("-")
        _require(len(bounds) in (1, 2))
        low, high = float(bounds[0]), float(bounds[-1])
        minimum, maximum = float(q.get("data-min", 0)), float(q.get("data-max", 100))
        value = float(answer[0])
        _require(minimum <= value <= maximum and minimum <= low <= high <= maximum)
        return low <= value <= high

    if kind in ("tf", "swipe"):
        rows = q.select(".quiz-tf" if kind == "tf" else ".quiz-card")
        expected = [row["data-answer"] for row in rows]
        _require(set(answer + expected) <= {"true", "false"})
    elif kind == "sort":
        expected = [item["data-bin"] for item in q.select(".quiz-chip")]
        _require(set(answer + expected) <= {group["data-bin"] for group in q.select(".quiz-bin")})
    elif kind == "fill":
        expected = [gap.get_text().strip() for gap in q.select(".quiz-gap")]
        extras = [word.strip() for word in q.get("data-extra", "").split("|")]
        _require(Counter(answer) <= Counter(expected + extras))
    elif kind == "game":
        expected = next(games)
    else:
        raise ValueError
    _require(len(answer) == len(expected))
    return answer == expected


def grade(
    html: str, catalog: dict, answers: list[list[str]], games: list[list[str]]
) -> tuple[int, int, int]:
    try:
        (quiz,) = BeautifulSoup(html, "html.parser").select(".quiz")
        questions = quiz.select(".quiz-q")
        threshold = int(quiz.get("data-pass") or catalog["passPercent"])
        _require(1 <= threshold <= 100 and questions and len(questions) == len(answers))
        _require(len(games) == len(quiz.select('.quiz-q[data-type="game"]')))
        rounds = iter(games)
        score = 0
        for question, answer in zip(questions, answers):
            _require(
                isinstance(answer, list)
                and answer
                and all(isinstance(s, str) and s.strip() for s in answer)
            )
            score += _correct(question, answer, catalog, rounds)
        return score, len(questions), threshold
    except (ValueError, KeyError, TypeError, ParserRejectedMarkup) as exc:
        raise HTTPException(422, "Проверьте ответы или обновите страницу теста.") from exc
