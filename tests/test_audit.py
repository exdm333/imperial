"""Private audit history is derived from the authenticated account and saved changes."""

import json
import secrets
from datetime import datetime, timedelta

from fastapi import Depends

from backend import auth

pytest_plugins = ("tests.test_auth", "tests.test_cms")

LOGS = "/api/admin/logs"


def member(admin, staff):
    credentials = {"login": "student", "password": secrets.token_urlsafe(16)}
    created = admin.post("/api/admin/users", json=credentials).json()
    assert staff.post("/api/login", json=credentials).is_success
    return created["id"]


def test_access_events_and_credentials(accounts):
    admin, staff, _, ip = accounts
    assert staff.get(LOGS).status_code == 401
    unknown = {"login": "unknown", "password": secrets.token_urlsafe(16)}
    assert staff.post("/api/login", json=unknown).status_code == 401
    user_id = member(admin, staff)
    assert staff.get(LOGS).status_code == 403
    assert staff.post("/api/logout").is_success
    assert staff.post("/api/logout").is_success
    password = secrets.token_urlsafe(16)
    path = f"/api/admin/users/{user_id}"
    assert admin.patch(path, json={"password": password, "active": False}).is_success
    assert admin.patch(path, json={"active": True}).is_success
    result = admin.get(LOGS)
    assert password not in result.text and unknown["password"] not in result.text
    assert "token_digest" not in result.text and admin.cookies[auth.COOKIE] not in result.text
    data = result.json()
    assert [row["action"] for row in data["items"]] == [
        "user_enable",
        "user_disable",
        "password_change",
        "logout",
        "access_denied",
        "login",
        "user_create",
        "login",
        "login",
    ]
    failed = data["items"][-2]
    assert failed["status"] == "failed" and failed["user_id"] is None
    assert failed["session_id"] is None and failed["ip"] == ip
    rows = admin.get(LOGS, params={"user_id": user_id}).json()["items"]
    assert [row["status"] for row in rows] == ["success", "failed", "success"]
    assert len({row["session_id"] for row in rows}) == 1
    for row in rows:
        assert row["user_id"] == user_id and row["login"] == "student"
        assert row["ip"] == ip and row["device"] and row["session_id"]
        assert datetime.fromisoformat(row["at"]).utcoffset() == timedelta(0)
        assert row["category"] == "auth" and row["source"] == "server"


def test_restricted_client_events_and_snapshot_pagination(accounts):
    admin, staff, _, _ = accounts
    assert staff.post("/api/events", json={}).status_code == 401
    uid = member(admin, staff)
    assert staff.post("/api/activity", json={"path": "/admin"}).status_code == 403
    assert staff.post("/api/activity", json={"path": "/?q=private"}).status_code == 422
    data = {"account": uid, "action": "open_module", "path": "/", "target": "module-2"}

    def send(**changes):
        return staff.post("/api/events", json={**data, **changes}).status_code

    assert send(account=uid + 1) == 409
    assert send(action="admin_editor") == send(action="preview") == send(path="/admin") == 403
    assert send(action="login") == send(action="user_create") == send(action="page_view") == 422
    assert send(path="/?q=private") == send(path="/api/admin/logs") == 422
    assert send(target="a" * 65) == send(target="<script>") == send(action="typo") == 422
    assert send(target="private") == send(target="page-private") == 422
    assert send(ip="192.0.2.1") == send(source="server") == send(text="sensitive") == 422
    assert send() == send(action="open_menu", target="") == 200
    params = {"user_id": uid, "category": "navigation", "limit": 1}
    page = admin.get(LOGS, params=params).json()
    assert page["has_more"] and "total" not in page and len(page["items"]) == 1
    assert page["categories"]["navigation"] and page["actions"]["open_menu"]
    assert page["action_categories"]["open_menu"] == "navigation"
    first = page["items"][0]
    assert first["action"] == "open_menu" and first["source"] == "client"
    assert send(action="search") == 200
    next_page = admin.get(LOGS, params={**params, "offset": 1, "until": first["id"]}).json()
    assert not next_page["has_more"]
    second = next_page["items"][0]
    assert second["id"] < first["id"] and second["detail"] == "module-2"
    assert admin.get(LOGS, params={"action": "open_module"}).json()["items"] == [second]
    for query in ("limit=201", "offset=-1", "category=bad", "action=bad", "until=0"):
        assert admin.get(LOGS + "?" + query).status_code == 422


def test_documents_exclude_search_previews_and_prefetch(accounts):
    admin, _, _, _ = accounts
    path = "/pages/intro.html"

    @admin.app.get(path, dependencies=[Depends(auth.current_user)])
    def lesson():
        return {"ok": True}

    for headers in [
        {"sec-fetch-dest": "empty", "accept": "text/html"},
        {"sec-fetch-dest": "iframe"},
        {"sec-fetch-dest": "document", "purpose": "prefetch"},
        {"sec-purpose": "prefetch;prerender", "accept": "text/html"},
        {"accept": "*/*"},
    ]:
        assert admin.get(path, headers=headers).is_success
    assert admin.post("/api/activity", json={"path": path}).is_success
    assert not admin.get(LOGS, params={"action": "page_view"}).json()["items"]
    assert admin.get(path + "?private", headers={"sec-fetch-dest": "document"}).is_success
    assert admin.get(path, headers={"accept": "text/html"}).is_success
    rows = admin.get(LOGS, params={"action": "page_view"}).json()["items"]
    assert [row["path"] for row in rows] == [path, path]


def test_progress_and_tool_updates_never_store_input_or_activity(accounts):
    admin, staff, _, _ = accounts
    uid = member(admin, staff)

    def save(values):
        return staff.put("/api/state", json={"account": uid, "values": values}).status_code

    progress = {"done": {"intro": 123}, "quiz": {}}
    update = {
        "imperial-progress": json.dumps(progress),
        "imperial-salary": '{"private":123}',
        "imperial-activity": '{"private":123}',
        "imperial-checklist:shift_checklist": '["private"]',
        "imperial-theme": "dark",
    }
    assert save(update) == save(update) == 200
    progress["quiz"]["basics-test"] = {"passed": False, "private": "answer"}
    progress["done"]["private"] = 123
    assert save({"imperial-progress": json.dumps(progress)}) == 200
    assert save({"imperial-progress": '{"done":{},"quiz":{}}'}) == 200
    # Roll back both the profile update and its log entry on validation errors.
    assert save({"imperial-salary": "[]", "imperial-theme": "invalid"}) == 422
    response = admin.get(LOGS, params={"user_id": uid})
    assert "private" not in response.text
    rows = response.json()["items"]
    assert [row["action"] for row in rows] == [
        "progress_reset",
        "quiz_result",
        "theme",
        "salary",
        "lesson_complete",
        "checklist",
        "login",
    ]
    assert rows[1]["path"] == "/pages/basics-test.html"
    assert rows[4]["path"] == "/pages/intro.html"


def test_only_committed_cms_changes_enter_history(editor):
    from backend import audit, main

    client, _ = editor
    client.app.include_router(audit.router)
    page = "/api/admin/pages/intro"
    client.app.add_api_route("/api/admin/pages/{slug}/preview", main.preview, methods=["POST"])
    draft = {
        "version": client.get(page).json()["version"],
        "title": "Title",
        "html": "<p>Private draft</p>",
    }
    assert client.post(page + "/preview", json=draft).is_success
    assert client.put(page, json=draft).is_success
    assert client.put(page, json=draft).status_code == 409
    for name in ("settings", "catalog"):
        url = "/api/admin/" + name
        assert client.put(url, json=client.get(url).json()).is_success
    response = client.get(LOGS, params={"category": "admin"})
    assert "Private draft" not in response.text
    assert [row["action"] for row in response.json()["items"]] == [
        "catalog_edit",
        "settings_edit",
        "page_edit",
    ]
