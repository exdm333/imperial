import pytest
from fastapi import HTTPException

from backend.quiz import grade

CATALOG = {"passPercent": 80, "shift": {"arrival": "08:40"}}


@pytest.mark.parametrize(
    "question,right,wrong",
    [
        ('data-answer="2"><i class="quiz-option"></i><i class="quiz-option"></i>', ["2"], ["1"]),
        (
            'data-type="multi" data-answer="1,2"><i class="quiz-option"></i><i class="quiz-option"></i>',
            ["2", "1"],
            ["1"],
        ),
        (
            'data-type="order"><ol class="quiz-order"><li data-pos="2"></li><li data-pos="1"></li></ol>',
            ["2", "1"],
            ["1", "2"],
        ),
        (
            'data-type="match"><ul class="quiz-match"><li></li><li></li></ul>',
            ["1", "2"],
            ["2", "1"],
        ),
        ('data-type="tf"><div class="quiz-tf" data-answer="false"></div>', ["false"], ["true"]),
        ('data-type="swipe"><div class="quiz-card" data-answer="true"></div>', ["true"], ["false"]),
        ('data-type="input" data-format="time" data-answer-shift="arrival">', ["8:40"], ["8:50"]),
        ('data-type="input" data-format="number" data-answer="33">', ["033"], ["3"]),
        (
            'data-type="input" data-format="text" data-answer="Ответ|Ещё один">',
            [" еще  ОДИН "],
            ["нет"],
        ),
        ('data-type="input" data-answer="8:35">', ["8.35"], ["8:36"]),
        ('data-type="range" data-answer="3-6">', ["6"], ["7"]),
        (
            'data-type="pick"><p class="quiz-pick"><span></span><span data-wrong></span></p>',
            ["2"],
            ["1"],
        ),
        ('data-type="fill" data-extra="да"><span class="quiz-gap">нет</span>', ["нет"], ["да"]),
        (
            'data-type="sort"><i class="quiz-chip" data-bin="1"></i><i class="quiz-bin" data-bin="1"></i><i class="quiz-bin" data-bin="2"></i>',
            ["1"],
            ["2"],
        ),
    ],
)
def test_complete_answer_required_for_each_point(question, right, wrong):
    html = f'<div class="quiz"><div class="quiz-q" {question}</div></div>'
    assert grade(html, CATALOG, [right], []) == (1, 1, 80)
    assert grade(html, CATALOG, [wrong], []) == (0, 1, 80)


def test_quiz_threshold_and_issued_games():
    html = """<div class="quiz" data-pass="95">
      <div class="quiz-q" data-type="game"></div>
      <div class="quiz-q" data-type="input" data-answer="5"></div>
      <div class="quiz-q" data-type="game"></div>
    </div>"""
    games = [["0:1", "0:2"], ["0:0", "1:1"]]
    assert grade(html, CATALOG, [games[0], ["5"], games[1]], games) == (3, 3, 95)
    assert grade(html, CATALOG, [games[1], ["5"], games[0]], games) == (1, 3, 95)


@pytest.mark.parametrize("answers", [[], [[]], [[""]], [["1"], ["1"]], [["1", "1"]], [["9"]]])
def test_reject_invalid_submissions(answers):
    html = '<div class="quiz"><div class="quiz-q" data-answer="1"><i class="quiz-option"></i></div></div>'
    with pytest.raises(HTTPException) as exc:
        grade(html, CATALOG, answers, [])
    assert exc.value.status_code == 422


@pytest.mark.parametrize("contents", ["", '<div class="quiz-q" data-type="game"></div>'])
def test_empty_quiz_or_missing_game_cannot_pass(contents):
    with pytest.raises(HTTPException) as exc:
        grade(f'<div class="quiz">{contents}</div>', CATALOG, [["0:0"]] if contents else [], [])
    assert exc.value.status_code == 422
