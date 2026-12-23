"""Publication, visibility and concurrent edits in the authenticated news feed."""

import secrets

import pytest

from backend import news

pytest_plugins = ("tests.test_auth",)
ADMIN = "/api/admin/news"
FEED = "/api/news"
UNREAD = FEED + "/unread"
READ = FEED + "/read"
STORY = {"title": "Изменение графика", "body": "В субботу открываемся в 10:00."}


@pytest.fixture
def clients(accounts):
    admin, staff, scope, _ = accounts
    with scope() as db:
        news.Post.__table__.create(db.connection())
        news.NewsRead.__table__.create(db.connection())
        db.commit()
    admin.app.include_router(news.router)
    assert staff.get(FEED).status_code == 401
    assert staff.get(UNREAD).status_code == 401
    assert staff.post(READ).status_code == 401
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


def test_read_batch_is_private_and_counts_all_pages(clients):
    admin, staff = clients
    staff_id = staff.get("/api/me").json()["id"]
    admin_id = admin.get("/api/me").json()["id"]
    for _ in range(13):
        assert admin.post(ADMIN, json={**STORY, "published": True}).status_code == 201
    draft = admin.post(ADMIN, json=STORY).json()
    page = staff.get(FEED).json()
    assert page["unread_news"] == 13
    assert len(page["items"]) == 12 and all(item["unread"] for item in page["items"])
    first, second = page["items"][:2]
    items = [{"id": post["id"], "published_at": post["published_at"]} for post in (first, second)]
    items.extend([items[0], {**items[0], "id": draft["id"]}])
    assert staff.post(READ, json={"account": admin_id, "items": items}).status_code == 409
    assert staff.get(UNREAD).json() == {"account": staff_id, "unread_news": 13}
    for invalid in ([], items * 26, [{"id": 0}], [{"id": 1, "published_at": None}]):
        assert staff.post(READ, json={"account": staff_id, "items": invalid}).status_code == 422
    for _ in range(2):
        response = staff.post(READ, json={"account": staff_id, "items": items})
        assert response.json() == {"unread_news": 11}
    assert staff.get(UNREAD).json()["unread_news"] == 11
    assert admin.get(UNREAD).json()["unread_news"] == 13
    assert all(item["unread"] for item in admin.get(FEED).json()["items"])
    seen = staff.get(FEED).json()["items"]
    assert [item["unread"] for item in seen] == [False, False] + [True] * 10
    assert staff.get(FEED + "?offset=12").json()["items"][0]["unread"]


def test_read_status_follows_publication(clients):
    admin, staff = clients
    post = admin.post(ADMIN, json={**STORY, "published": True}).json()
    path = f"{ADMIN}/{post['id']}"
    receipt = {"id": post["id"], "published_at": post["published_at"]}
    payload = {"account": staff.get("/api/me").json()["id"], "items": [receipt]}
    assert staff.post(READ, json=payload).json()["unread_news"] == 0
    edit = {**STORY, "pinned": True, "published": True, "version": post["version"]}
    pinned = admin.put(path, json=edit).json()
    assert not staff.get(FEED).json()["items"][0]["unread"]
    hidden = admin.put(path, json={**STORY, "version": pinned["version"]}).json()
    assert staff.post(READ, json=payload).json()["unread_news"] == 0
    assert admin.get(UNREAD).json()["unread_news"] == 0
    new = admin.put(path, json={**edit, "version": hidden["version"]}).json()
    assert staff.post(READ, json=payload).json()["unread_news"] == 1
    receipt["published_at"] = new["published_at"]
    assert staff.post(READ, json=payload).json()["unread_news"] == 0
    assert admin.delete(path + f"?version={new['version']}").is_success
    assert staff.post(READ, json=payload).json()["unread_news"] == 0
    assert admin.get(UNREAD).json()["unread_news"] == 0
