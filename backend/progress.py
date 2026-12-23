"""Only the current lesson and server-graded quiz attempts can advance a course."""

import hashlib
import json
import secrets
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from redis.exceptions import RedisError
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import auth, cms, games, quiz
from .db import cache, get_db, settings
from .state import AccountValue

router = APIRouter(prefix="/api/progress")
Member = Annotated[auth.User, Depends(auth.current_user)]
DB = Annotated[Session, Depends(get_db)]
PROGRESS = "imperial-progress"
ACTIVITY = "imperial-activity"
LESSONS = {item["slug"] for m in cms.SOURCE["modules"] for item in m["lessons"]}
EXPIRED = "Занятие изменилось или истекло. Обновите страницу."


def _load(value, key):
    # Older clients could save incomplete or malformed JSON. Keep valid sections.
    try:
        data = json.loads(value or "{}")
    except (ValueError, RecursionError):
        data = None
    if not isinstance(data, dict):
        data = {}
    if key == PROGRESS:
        for field in ("done", "quiz"):
            if not isinstance(data.get(field), dict):
                data[field] = {}
    else:
        if not isinstance(data.get("days"), list):
            data["days"] = []
        if not isinstance(data.get("time"), dict):
            data["time"] = {}
        for field in ("started", "last"):
            if not isinstance(data.get(field), int):
                data.pop(field, None)
    return data


def _available(catalog, slug, progress):
    # Use the published order, including any reordering by the editor.
    done = progress["done"]
    for module in catalog["modules"]:
        for item in module["lessons"]:
            if item["slug"] == slug:
                return item
            if not done.get(item["slug"]):
                return None
    return None


def _key(db, token):
    actor = db.info["actor"]
    return f"imperial:lesson:{actor['user_id']}:{actor['session_id']}:{token}"


def _revision(html, catalog):
    source = [html, catalog["passPercent"], catalog["shift"]]
    return hashlib.sha256(json.dumps(source, sort_keys=True).encode()).hexdigest()


def open_lesson(db: Session, slug: str, html: str, state: dict) -> dict:
    # Search indexing and locked pages must never issue a completion token.
    if slug not in LESSONS or not db.info.get("document"):
        return {}
    catalog = cms.read_catalog(db)["data"]
    lesson = _available(catalog, slug, _load(state.get(PROGRESS), PROGRESS))
    if not lesson:
        return {}
    token = secrets.token_urlsafe(24)
    page = {"slug": slug, "opened": int(auth.now().timestamp())}
    result = {"lessonToken": token}
    if lesson.get("type") == "quiz":
        result["games"] = games.generate(html)
        page.update(
            revision=_revision(html, catalog),
            solutions=games.solutions(result["games"]),
            turn=0,
        )
    _save_page(db, token, page)
    return result


def _save_page(db, token, page, *, replace=False):
    options = {"xx": True, "keepttl": True} if replace else {"ex": settings.session_hours * 3600}
    try:
        if not cache.set(_key(db, token), json.dumps(page), **options):
            raise HTTPException(410, EXPIRED)
    except RedisError:
        raise HTTPException(503, "Занятие временно недоступно. Повторите попытку позже.") from None


class Lesson(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    account: int
    token: str = Field(pattern=r"^[a-zA-Z0-9_-]{32}$")


class Completion(Lesson):
    answers: list[list[str]] | None = None
    turn: int | None = None


def _page(db, user, data):
    if data.account != user.id:
        raise HTTPException(409, "Аккаунт изменился. Обновите страницу.")
    # Serialize read/modify/write even before the first account_values row exists.
    db.scalar(select(auth.User.id).where(auth.User.id == user.id).with_for_update())
    try:
        value = cache.get(_key(db, data.token))
    except RedisError:
        raise HTTPException(503, "Повторите попытку сохранения через минуту.") from None
    if not value:
        raise HTTPException(410, EXPIRED)
    return json.loads(value)


def _read(db, user, key):
    row = db.get(AccountValue, (user.id, key))
    return _load(row.value if row else None, key)


def _store(db, user, key, value):
    db.merge(AccountValue(user_id=user.id, key=key, value=json.dumps(value)))


def _attempt(previous, score, total, threshold, now):
    passed = score * 100 >= threshold * total
    current = {"score": score, "total": total, "at": now}
    if not isinstance(previous, dict):
        previous = {}
    count = previous.get("attempts")
    legacy = bool(previous) and not (isinstance(count, int) and count > 0)
    attempts = None if legacy else (count or 0) + 1
    best = previous.get("best") or previous
    if (
        not isinstance(best, dict)
        or not isinstance(best.get("total"), int)
        or not isinstance(best.get("score"), int)
        or best["total"] <= 0
        or score * best["total"] > best["score"] * total
    ):
        best = current
    return {
        **current,
        "passed": passed,
        "pass": threshold,
        "attempts": attempts,
        "first": previous.get("first") if previous else current,
        "best": {k: best.get(k) for k in current},
        "passedOn": previous.get("passedOn")
        or (attempts if passed and not previous.get("passed") else None),
        "passedAt": previous.get("passedAt") or (now if passed else None),
    }


@router.get("")
def read_progress(db: DB, user: Member):
    return {
        "account": user.id,
        PROGRESS: _read(db, user, PROGRESS),
        ACTIVITY: _read(db, user, ACTIVITY),
    }


@router.post("")
def complete(data: Completion, db: DB, user: Member):
    page = _page(db, user, data)
    slug = page["slug"]
    catalog = cms.read_catalog(db)["data"]
    progress = _read(db, user, PROGRESS)
    lesson = _available(catalog, slug, progress)
    if not lesson:
        raise HTTPException(403, "Сначала пройдите предыдущие занятия.")
    done = progress["done"]
    results = progress["quiz"]
    now = int(auth.now().timestamp() * 1000)
    response = {PROGRESS: progress}
    path = f"/pages/{slug}.html"
    if lesson.get("type") == "quiz":
        if not data.answers or sum(len(s) for a in data.answers for s in a) > 65536:
            raise HTTPException(422, "Проверьте ответы на вопросы.")
        html = cms.render_page(db, slug)
        if data.turn != page["turn"] or page["revision"] != _revision(html, catalog):
            raise HTTPException(410, EXPIRED)
        score, total, threshold = quiz.grade(html, catalog, data.answers, page["solutions"])
        result = _attempt(results.get(slug) or {}, score, total, threshold, now)
        results[slug] = result
        if result["passed"]:
            done.setdefault(slug, now)
        auth.record(db, "quiz_result", slug, path=path)
        # Each retry gets a fresh set of rounds. Replaying a submission cannot add attempts.
        response["games"] = games.generate(html)
        page.update(solutions=games.solutions(response["games"]), turn=page["turn"] + 1)
    elif data.answers is not None or data.turn is not None:
        raise HTTPException(422, "В этом уроке нет теста.")
    elif not done.get(slug):
        done[slug] = now
        auth.record(db, "lesson_complete", slug, path=path)
    else:
        return response
    _store(db, user, PROGRESS, progress)
    if "games" in response:
        db.flush()
        _save_page(db, data.token, page, replace=True)
    db.commit()
    return response


class Heartbeat(Lesson):
    offset: int = Field(ge=-840, le=720)


@router.post("/time")
def study_time(data: Heartbeat, db: DB, user: Member):
    page = _page(db, user, data)
    activity = _read(db, user, ACTIVITY)
    now = auth.now()
    second = int(now.timestamp())
    activity.setdefault("started", int(now.timestamp() * 1000))
    day = (now - timedelta(minutes=data.offset)).date().isoformat()
    days = activity["days"]
    if day not in days:
        days.append(day)
    # Bound active study time by elapsed server time, also across concurrent tabs.
    last = max(page["opened"], activity.get("last") or 0)
    elapsed = second - last
    if 0 < elapsed <= 40:
        times = activity["time"]
        slug = page["slug"]
        previous = times.get(slug)
        times[slug] = (previous if isinstance(previous, int) else 0) + min(elapsed, 30)
    activity["last"] = second
    _store(db, user, ACTIVITY, activity)
    db.commit()
    return {ACTIVITY: activity}
