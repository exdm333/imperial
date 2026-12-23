"""Only the open lesson and server-checked answers can change course progress."""

import json
import secrets

import pytest
from bs4 import BeautifulSoup

from backend import cms, main, news, progress

pytest_plugins = ("tests.test_auth",)
API = "/api/progress"
KEY = "imperial-progress"
TIME = "imperial-activity"


@pytest.fixture
def course(accounts):
    admin, staff, scope, _ = accounts
    with scope() as db:
        for model in [cms.Document, news.Post, news.NewsRead]:
            model.__table__.create(db.connection())
        cms.seed_content(db)
        db.commit()
    api = admin.app
    api.include_router(progress.router)
    api.include_router(cms.router)
    api.add_api_route("/pages/{slug}.html", main.page)
    api.add_api_route("/", main.home)
    assert staff.get(API).status_code == 401
    assert staff.post(API, json={}).status_code == 401
    credentials = {"login": "student", "password": secrets.token_urlsafe(16)}
    uid = admin.post("/api/admin/users", json=credentials).json()["id"]
    assert staff.post("/api/login", json=credentials).is_success
    return admin, staff, uid


def open_page(client, slug, dest="document"):
    response = client.get(f"/pages/{slug}.html", headers={"sec-fetch-dest": dest})
    assert response.is_success
    return json.loads(
        BeautifulSoup(response.text, "html.parser").select_one("#account-data").string
    )


def test_course_data_is_read_only_in_all_accounts(course):
    admin, staff, uid = course
    for client in (admin, staff):
        account = client.get("/api/me").json()["id"]
        assert "lessonToken" not in open_page(client, "intro", "empty")
        assert "lessonToken" not in open_page(client, "turbo_auth")
        assert "lessonToken" not in open_page(client, "auth-test")
        intro = open_page(client, "intro")
        payload = {"account": account, "token": intro["lessonToken"]}
        assert client.post(API, json={**payload, "account": 0}).status_code == 409
        assert client.post(API, json={**payload, "slug": "final-test"}).status_code == 422
        assert client.post(API, json={**payload, "answers": [["1"]]}).status_code == 422
        assert client.post(API + "/time", json={**payload, "offset": 0}).is_success
        assert client.post(API, json=payload).is_success
        saved = client.get(API).json()
        assert list(saved[KEY]["done"]) == ["intro"]
        assert saved[TIME]["started"] > 0
        assert client.post(API, json=payload).json()[KEY] == saved[KEY]
        assert "lessonToken" in open_page(client, "turbo_auth")
        for key in [KEY, TIME]:
            for value in (
                None,
                "{}",
                '{"done":{},"quiz":{}}',
                '{"done":{"final-test":1}}',
            ):
                data = {
                    "account": account,
                    "values": {key: value, "imperial-theme": "light"},
                }
                assert client.put("/api/state", json=data).status_code == 422
        assert client.get(API).json() == saved
        assert "imperial-theme" not in open_page(client, "intro")["state"]
    # A different account cannot use the student's page token.
    payload["account"] = admin.get("/api/me").json()["id"]
    assert admin.post(API, json=payload).status_code == 410
    entries = admin.get("/api/admin/logs", params={"user_id": uid, "action": "lesson_complete"})
    assert [row["path"] for row in entries.json()["items"]] == ["/pages/intro.html"]


def test_quiz_requires_answers_and_cannot_revoke_a_pass(course):
    admin, staff, uid = course
    for slug in ("intro", "turbo_auth", "turbo_sessions"):
        token = open_page(staff, slug)["lessonToken"]
        assert staff.post(API, json={"account": uid, "token": token}).is_success
    url = "/api/admin/pages/auth-test"
    page = admin.get(url).json()
    quiz = """<div class="quiz" data-pass="50">
        <div class="quiz-q" data-type="input" data-answer="Москва"></div>
        <div class="quiz-q" data-type="input" data-answer="Казань"></div></div>"""
    draft = {"version": page["version"], "title": page["title"], "html": quiz}
    assert admin.put(url, json=draft).is_success
    token = open_page(staff, "auth-test")["lessonToken"]
    payload = {"account": uid, "token": token, "turn": 0}
    assert staff.post(API, json=payload).status_code == 422
    assert staff.post(API, json={**payload, "passed": True, "score": 2}).status_code == 422
    assert staff.post(API, json={**payload, "answers": [["Москва"]]}).status_code == 422

    def send(turn, word):
        return staff.post(API, json={**payload, "turn": turn, "answers": [[word], ["private"]]})

    failed = send(0, "private").json()[KEY]
    assert "auth-test" not in failed["done"]
    assert send(0, "Москва").status_code == 410
    passed = send(1, "Москва").json()[KEY]
    assert "auth-test" in passed["done"]
    retry = send(2, "private").json()[KEY]
    assert retry["done"] == passed["done"]
    result = retry["quiz"]["auth-test"]
    assert result["attempts"] == 3 and result["passedOn"] == 2
    assert result["first"]["score"] == result["score"] == 0
    assert result["best"]["score"] == 1
    assert result["pass"] == 50 and result["total"] == 2
    entries = admin.get("/api/admin/logs", params={"user_id": uid, "action": "quiz_result"})
    assert "private" not in entries.text and "Москва" not in entries.text
    assert [row["path"] for row in entries.json()["items"]] == ["/pages/auth-test.html"] * 3

    draft.update(version=admin.get(url).json()["version"], html=quiz.replace("50", "100"))
    assert admin.put(url, json=draft).is_success
    assert send(3, "Москва").status_code == 410
    assert staff.get(API).json()[KEY] == retry


def test_order_is_checked_again_after_edit(course):
    admin, staff, uid = course
    token = open_page(staff, "intro")["lessonToken"]
    url = "/api/admin/catalog"
    catalog = admin.get(url).json()
    modules = catalog["data"]["modules"]
    modules[0], modules[1] = modules[1], modules[0]
    assert admin.put(url, json=catalog).is_success
    assert staff.post(API, json={"account": uid, "token": token}).status_code == 403
    assert "lessonToken" in open_page(staff, "turbo_auth")
    assert "lessonToken" not in open_page(staff, "intro")


def test_existing_cms_page_keeps_edits_without_reset(course, accounts):
    admin, staff, _ = course
    with accounts[2]() as db:
        index = db.get(cms.Document, "page:index")
        catalog = db.get(cms.Document, "catalog")
        cms._update(
            index,
            html='<p>Наш текст</p><button data-progress-reset="">Сбросить прогресс</button>',
        )
        messages = {
            **catalog.data["messages"],
            "progressReset": {},
            "resetProgress": {},
        }
        cms._update(catalog, messages=messages)
        db.commit()
    for html in (
        staff.get("/").text,
        admin.get("/api/admin/pages/index").json()["html"],
    ):
        assert (
            "Наш текст" in html
            and "data-progress-reset" not in html
            and "Сбросить прогресс" not in html
        )
    assert admin.get("/api/admin/catalog").json()["data"]["messages"] == cms.SOURCE["messages"]


def test_old_profile_and_unavailable_session_storage(course, accounts, monkeypatch):
    _, staff, uid = course
    with accounts[2]() as db:
        db.add(
            progress.AccountValue(user_id=uid, key=KEY, value='{"done":{"intro":125},"quiz":null}')
        )
        db.add(
            progress.AccountValue(user_id=uid, key=TIME, value='{"time":null,"days":"yesterday"}')
        )
        db.commit()
    payload = {"account": uid, "token": open_page(staff, "turbo_auth")["lessonToken"]}
    assert staff.post(API + "/time", json={**payload, "offset": 0}).is_success
    assert staff.post(API + "/time", json={**payload, "offset": 0, "time": 9000}).status_code == 422

    def unavailable(*args):
        raise progress.RedisError

    with monkeypatch.context() as patch:
        patch.setattr(progress.cache, "get", unavailable)
        assert staff.post(API, json=payload).status_code == 503
    assert staff.get(API).json()[KEY] == {"done": {"intro": 125}, "quiz": {}}
    done = staff.post(API, json=payload).json()[KEY]["done"]
    assert done["intro"] == 125 and done["turbo_auth"] > 125
