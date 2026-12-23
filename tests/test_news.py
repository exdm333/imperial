"""Publication, visibility and concurrent edits in the authenticated news feed."""

import secrets

import pytest

from backend import news

pytest_plugins = ("tests.test_auth",)
ADMIN = "/api/admin/news"
FEED = "/api/news"
STORY = {"title": "Изменение графика", "body": "В субботу открываемся в 10:00."}


@pytest.fixture
def clients(accounts):
    admin, staff, scope, _ = accounts
    with scope() as db:
        news.Post.__table__.create(db.connection())
        db.commit()
    admin.app.include_router(news.router)
    assert staff.get(FEED).status_code == 401
    assert staff.get(ADMIN).status_code == 401
    account = {"login": "member", "password": secrets.token_urlsafe(16)}
    assert admin.post("/api/admin/users", json=account).is_success
    assert staff.post("/api/login", json=account).is_success
    return admin, staff


def test_publish_and_withdraw(clients):
    admin, staff = clients
    draft = admin.post(ADMIN, json=STORY).json()
    path = f"{ADMIN}/{draft['id']}"
    assert draft["published_at"] is None
    assert not staff.get(FEED).json()["items"]
    assert not admin.get(FEED).json()["items"]
    assert admin.get(ADMIN + "?status=draft").json()["items"][0]["id"] == draft["id"]
    assert staff.get(ADMIN).status_code == staff.get(path).status_code == 403
    assert staff.post(ADMIN, json=STORY).status_code == 403
    payload = {**STORY, "published": True, "version": draft["version"]}
    assert staff.put(path, json=payload).status_code == 403
    assert staff.delete(path + "?version=1").status_code == 403

    published = admin.put(path, json=payload).json()
    assert published["published_at"]
    assert not admin.get(ADMIN + "?status=draft").json()["items"]
    assert admin.get(ADMIN + "?status=published").json()["items"][0]["id"] == draft["id"]
    assert admin.put(path, json=payload).status_code == 409
    assert admin.delete(path + "?version=1").status_code == 409
    payload.update(version=published["version"], title="Уточнение", pinned=True)
    edited = admin.put(path, json=payload).json()
    assert edited["published_at"] == published["published_at"]
    [item] = staff.get(FEED).json()["items"]
    assert item["title"] == "Уточнение" and item["pinned"] and "version" not in item
    payload.update(version=edited["version"], published=False)
    hidden = admin.put(path, json=payload).json()
    assert not staff.get(FEED).json()["items"]
    assert admin.get(path).json() == hidden
    assert admin.delete(path + f"?version={hidden['version']}").is_success
    assert admin.get(path).status_code == 404
    assert not admin.get(ADMIN).json()["items"]
    logs = admin.get("/api/admin/logs")
    assert STORY["body"] not in logs.text
    assert [row["action"] for row in logs.json()["items"] if row["action"].startswith("news_")] == [
        "news_delete",
        "news_withdraw",
        "news_edit",
        "news_publish",
        "news_create",
    ]


def test_order_paging_and_validation(clients):
    admin, staff = clients
    assert admin.get(ADMIN + "/999999999999999999999").status_code == 422
    for changes in (
        {"body": "   "},
        {"title": ""},
        {"body": "\x00"},
        {"published": "false"},
        {"title": "a" * 161},
        {"body": "b" * 12001},
        {"author": 1},
    ):
        assert admin.post(ADMIN, json={**STORY, **changes}).status_code == 422
    for number in range(14):
        assert (
            admin.post(
                ADMIN,
                json={**STORY, "title": f"№ {number}", "published": True, "pinned": number == 1},
            ).status_code
            == 201
        )
    assert admin.post(ADMIN, json={**STORY, "pinned": True}).status_code == 201
    first = staff.get(FEED).json()
    assert first["has_more"]
    assert [item["title"] for item in first["items"]][:3] == ["№ 1", "№ 13", "№ 12"]
    last = staff.get(FEED + "?offset=12").json()
    assert not last["has_more"]
    assert [item["title"] for item in last["items"]] == ["№ 2", "№ 0"]
    assert staff.get(FEED + "?offset=-1").status_code == 422
