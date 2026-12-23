from backend.games import SCENES, generate, solutions


def quiz(*modes):
    return (
        '<div class="quiz">'
        + "".join(
            f'<div class="quiz-q" data-type="game" data-game="{mode}"></div>' for mode in modes
        )
        + "</div>"
    )


def test_shelf_and_audit_follow_displayed_codes():
    games = generate(quiz("shelf", "audit"))
    shelf, audit = (game[0] for game in games)
    labels = [opt["label"] for opt in shelf["options"]]
    assert len(set(labels)) == 6
    targets = shelf["task"].split("   •   ")
    parcels = [f"0:{i}" for i, label in enumerate(labels) if label in targets]
    differences = []
    for i, option in enumerate(audit["options"]):
        stored, actual = option["label"].split("   ↔   ")
        if stored != actual:
            differences.append(f"0:{i}")
    assert len(parcels) == len(differences) == 2
    assert solutions(games) == [parcels, differences]


def test_dialogues_keep_one_correct_reply_per_distinct_round():
    modes = ["access", "incident", "service"]
    games = generate(quiz(*modes))
    for mode, game, answers in zip(modes, games, solutions(games), strict=True):
        assert len({group["prompt"] for group in game}) == len(game) == 2
        expected = {prompt: first for prompt, first, *_ in SCENES[mode]}
        for i, (group, answer) in enumerate(zip(game, answers, strict=True)):
            index, option = answer.split(":")
            assert index == str(i)
            assert group["options"][int(option)]["label"] == expected[group["prompt"]]


def test_incomplete_editor_draft_preserves_game_order():
    games = generate(quiz("unknown", "shelf", ""))
    assert len(games) == 3
    assert games[0] == games[2] == []
    assert len(games[1][0]["options"]) == 6
