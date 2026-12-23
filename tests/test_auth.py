"""Integration tests against PostgreSQL and Redis. All SQL changes are rolled back."""

import secrets
from datetime import datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from backend import audit, auth, avatars, state
from backend.db import Base, engine, get_db, settings
from backend.state import AccountValue


@pytest.fixture
def accounts(monkeypatch):
    admin_password = secrets.token_urlsafe(24)
    monkeypatch.setattr(settings, "admin_login", "admin")
    monkeypatch.setattr(settings, "admin_password", SecretStr(admin_password))
    with engine.connect() as conn, conn.begin() as outer:
        schema = "test_auth_" + secrets.token_hex(8)
        conn.exec_driver_sql(f"CREATE SCHEMA {schema}")
        conn.exec_driver_sql(f"SET LOCAL search_path TO {schema}")
        Base.metadata.create_all(
            conn,
            tables=[
                auth.User.__table__,
                auth.Avatar.__table__,
                auth.LoginSession.__table__,
                auth.Action.__table__,
                AccountValue.__table__,
            ],
        )

        def db_scope():
            return Session(bind=conn, join_transaction_mode="create_savepoint")

        def test_db():
            with db_scope() as db:
                yield db

        with db_scope() as db:
            auth.seed_admin(db)
            db.commit()
        app = FastAPI()
        app.include_router(auth.router)
        app.include_router(audit.router)
        app.include_router(state.router)
        app.include_router(avatars.router)
        app.dependency_overrides[get_db] = test_db
        ip = "2001:db8::" + secrets.token_hex(2)
        with (
            TestClient(app, "https://testserver", client=(ip, 1234)) as admin,
            TestClient(app, "https://testserver", client=(ip, 5678)) as staff,
        ):
            assert admin.post(
                "/api/login", json={"login": "admin", "password": admin_password}
            ).is_success
            yield admin, staff, db_scope, ip
        outer.rollback()


def test_staff_session_lifecycle(accounts):
    admin, staff, db_scope, ip = accounts
    data = {"login": "Сотрудник", "password": secrets.token_urlsafe(20)}
    assert staff.get("/api/admin/users").status_code == 401
    assert staff.post("/api/login", json=data).status_code == 401
    result = admin.post("/api/admin/users", json=data)
    assert result.status_code == 201
    user_id = result.json()["id"]
    admin_path = f"/api/admin/users/{user_id}"
    data["login"] = data["login"].upper()
    assert admin.post("/api/admin/users", json=data).status_code == 409
    login = staff.post("/api/login", json=data)
    assert login.status_code == 200 and not login.json()["is_admin"]
    assert "httponly" in login.headers["set-cookie"].lower()
    assert staff.post("/api/admin/users", json=data).status_code == 403
    assert staff.get("/api/admin/logs").status_code == 403
    assert staff.get("/api/admin/sessions").status_code == 403

    def latest():
        return admin.get("/api/admin/sessions", params={"user_id": user_id}).json()["items"][0]

    s = latest()
    assert s["ip"] == ip and s["device"] and s["user_agent"]
    assert "token_digest" not in s and s["active"]
    assert staff.get("/api/me").is_success
    assert latest()["last_activity"] == s["last_activity"]
    assert staff.post("/api/activity", json={"path": "/pages/intro.html"}).is_success
    active = latest()
    assert active["path"] == "/pages/intro.html"
    assert datetime.fromisoformat(active["last_activity"]) > datetime.fromisoformat(s["login_at"])
    assert admin.get("/api/admin/stats").status_code == 404
    assert admin.post(f"/api/admin/sessions/{s['id']}/revoke").is_success
    assert staff.get("/api/me").status_code == 401
    assert not latest()["active"]

    assert staff.post("/api/login", json=data).is_success
    assert admin.patch(admin_path, json={"active": False}).is_success
    assert staff.get("/api/me").status_code == 401
    assert staff.post("/api/login", json=data).status_code == 401
    assert admin.patch(admin_path, json={"active": True}).is_success
    assert staff.get("/api/me").status_code == 401
    assert staff.post("/api/login", json=data).is_success
    new_password = secrets.token_urlsafe(24)
    assert admin.patch(admin_path, json={"password": new_password}).is_success
    assert staff.get("/api/me").status_code == 401
    assert staff.post("/api/login", json=data).status_code == 401
    data["password"] = new_password
    assert staff.post("/api/login", json=data).is_success
    with db_scope() as db:
        session = db.get(auth.LoginSession, latest()["id"])
        session.expires_at = session.login_at - timedelta(seconds=1)
        db.commit()
    assert staff.get("/api/me").status_code == 401


def test_admin_rotation_and_logout(accounts, monkeypatch):
    admin, _, db_scope, _ = accounts
    admin_id = admin.get("/api/me").json()["id"]
    assert admin.patch(f"/api/admin/users/{admin_id}", json={"active": False}).status_code == 403
    new_password = secrets.token_urlsafe(24)
    monkeypatch.setattr(settings, "admin_password", SecretStr(new_password))
    with db_scope() as db:
        auth.seed_admin(db)
        db.commit()
        assert db.scalars(select(auth.User)).one().id == admin_id
    assert admin.get("/api/me").status_code == 401
    assert admin.post("/api/login", json={"login": "admin", "password": new_password}).is_success
    assert admin.post("/api/logout").is_success
    assert auth.COOKIE not in admin.cookies
    assert admin.get("/api/admin/logs").status_code == 401


def test_admin_user_list_has_no_login_counts_or_learning_statistics(accounts):
    admin, _, _, _ = accounts
    created = admin.post(
        "/api/admin/users", json={"login": "student", "password": secrets.token_urlsafe(16)}
    ).json()
    current, student = admin.get("/api/admin/users").json()
    assert student == created
    assert current["last_login"] and current["last_activity"]
    assert student["last_login"] is None and student["last_activity"] is None
    assert (
        set(current)
        == set(student)
        == {
            "id",
            "name",
            "login",
            "is_admin",
            "active",
            "created_at",
            "last_login",
            "last_activity",
            "avatar_url",
        }
    )


def test_employee_name_is_independent_of_sign_in(accounts):
    admin, staff, _, _ = accounts
    credentials = {"login": "emp102", "password": secrets.token_urlsafe(24)}
    for invalid in ("", "  ", "Ан\x00на", "а" * 101):
        response = admin.post("/api/admin/users", json={**credentials, "name": invalid})
        assert response.status_code == 422
    created = admin.post(
        "/api/admin/users", json={**credentials, "name": "  Анна Петрова  "}
    ).json()
    assert created["name"] == "Анна Петрова" and created["login"] == "emp102"
    assert staff.post("/api/login", json=credentials).is_success
    profile = staff.get("/api/me/profile").json()
    assert profile["name"] == created["name"] and "login" not in profile
    path = f"/api/admin/users/{created['id']}"
    assert staff.patch(path, json={"name": "Проверка"}).status_code == 403
    assert admin.patch(path, json={"name": " "}).status_code == 422
    assert admin.patch(path, json={"login": "replacement"}).status_code == 422
    assert admin.patch(path, json={"name": "Анна Смирнова"}).is_success
    assert staff.get("/api/me").json()["name"] == "Анна Смирнова"
    assert admin.get("/api/admin/sessions").json()["items"][0]["name"] == "Анна Смирнова"
    log = admin.get("/api/admin/logs", params={"action": "name_change"}).json()["items"]
    assert len(log) == 1 and log[0]["detail"] == "emp102"
    assert staff.post("/api/login", json=credentials).is_success


def test_existing_users_gain_name_without_losing_credentials(monkeypatch):
    from backend import main

    with engine.connect() as conn, conn.begin() as outer:
        schema = "test_upgrade_" + secrets.token_hex(8)
        conn.exec_driver_sql(f"CREATE SCHEMA {schema}")
        conn.exec_driver_sql(f"SET LOCAL search_path TO {schema}")
        conn.exec_driver_sql(
            """CREATE TABLE users (
                id SERIAL PRIMARY KEY, login TEXT, login_key TEXT UNIQUE,
                password_hash TEXT, active BOOLEAN, is_admin BOOLEAN, created_at TIMESTAMPTZ
            )"""
        )
        conn.exec_driver_sql(
            "INSERT INTO users VALUES (DEFAULT, 'legacy', 'legacy', 'old-hash', true, false, now())"
        )
        sessions = sessionmaker(bind=conn, join_transaction_mode="create_savepoint")
        monkeypatch.setattr(main, "SessionLocal", sessions)
        monkeypatch.setattr(settings, "admin_login", "admin")
        main.initialize()
        with sessions.begin() as db:
            user = db.get(auth.User, 1)
            assert user.name is None and user.login == "legacy" and user.password_hash == "old-hash"
            user.name = "Иван"
        main.initialize()
        with sessions.begin() as db:
            assert db.get(auth.User, 1).name == "Иван"
        outer.rollback()
