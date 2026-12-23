"""CMS integration on an isolated PostgreSQL schema. CMS cache keys use unique revision IDs."""

import hashlib
import json
import secrets

import pytest
from bs4 import BeautifulSoup
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend import auth, cms
from backend.db import Base, cache, engine, get_db, settings

ADMIN = "/api/admin"


@pytest.fixture
def editor(monkeypatch):
    credentials = {"login": "editor", "password": secrets.token_urlsafe(24)}
    monkeypatch.setattr(settings, "admin_login", credentials["login"])
    monkeypatch.setattr(settings, "admin_password", SecretStr(credentials["password"]))
    with engine.connect() as conn, conn.begin() as outer:
        schema = "test_cms_" + secrets.token_hex(8)
        conn.exec_driver_sql(f"CREATE SCHEMA {schema}")
        conn.exec_driver_sql(f"SET LOCAL search_path TO {schema}")
        Base.metadata.create_all(conn)

        def session():
            return Session(bind=conn, join_transaction_mode="create_savepoint")

        def test_db():
            with session() as db:
                yield db

        with session() as db:
            auth.seed_admin(db)
            cms.seed_content(db)
            db.commit()
        api = FastAPI()
        api.include_router(auth.router)
        api.include_router(cms.router)
        api.dependency_overrides[get_db] = test_db
        ip = "2001:db8::" + secrets.token_hex(2)
        with TestClient(api, "https://testserver", client=(ip, 1234)) as client:
            assert client.get(f"{ADMIN}/pages").status_code == 401
            assert client.post("/api/login", json=credentials).is_success
            yield client, session
        outer.rollback()


def test_page_updates_and_redis(editor):
    client, session = editor
    pages = client.get(f"{ADMIN}/pages").json()
    assert {p["slug"] for p in pages} == set(cms.PAGES)
    url = f"{ADMIN}/pages/intro"
    original = client.get(url).json()
    with session() as db:
        cache_id = db.get(cms.Document, "page:intro").cache_id
    key = f"imperial:cms:{cache_id}"
    assert 0 < cache.ttl(key) <= 600
    assert json.loads(cache.get(key))["html"] == original["html"]
    changed = {
        "version": original["version"],
        "title": "Первый урок",
        "html": (
            '<h1>Новый материал</h1><p onclick="alert(1)">Текст</p>'
            '<script>alert(2)</script><a href="javascript:alert(3)">Ссылка</a>'
            '<div data-who="&lt;img src=x onerror=alert(4)&gt;"></div>'
        ),
    }
    result = client.put(url, json=changed)
    assert result.is_success
    assert "alert" not in result.json()["html"]
    assert client.put(url, json=changed).status_code == 409
    assert client.get(url).json() == result.json()
    assert client.get(f"{ADMIN}/pages/missing").status_code == 404
    with session() as db:
        cms.seed_content(db)
        db.commit()
        html = cms.render_page(db, "intro")
        assert "Новый материал" in html and "alert" not in html
        assert "<title>Первый урок — IMPERIAL PVZ</title>" in html
        assert cms.get_catalog(db)["modules"][0]["lessons"][0]["title"] == changed["title"]
        token = db.scalar(select(cms.Document.cache_id).where(cms.Document.key == "page:intro"))
        assert token != cache_id
        assert json.loads(cache.get(f"imperial:cms:{token}"))["html"] == result.json()["html"]
    employee = {"login": "employee", "password": secrets.token_urlsafe(24)}
    assert client.post(f"{ADMIN}/users", json=employee).is_success
    assert client.post("/api/login", json=employee).is_success
    assert client.get(url).status_code == 403
    assert client.put(url, json=changed).status_code == 403


def test_home_upgrade_preserves_edits(editor, monkeypatch):
    client, session = editor
    legacy_html = '<section class="paths">Старая главная</section>'
    monkeypatch.setattr(cms, "LEGACY_HOME_SHA256", hashlib.sha256(legacy_html.encode()).hexdigest())
    with session() as db:
        home = db.get(cms.Document, "page:index")
        home.data = {**home.data, "html": legacy_html}
        settings = db.get(cms.Document, "settings")
        settings.data = {**settings.data, "background": "#1F2023"}
        db.commit()
        cms.seed_content(db)
        db.commit()
        assert cms.get_settings(db)["background"] == cms.DEFAULTS["background"]
        assert cms.get_page("index", db)["html"] == cms._template("index")[1]

    url = f"{ADMIN}/settings"
    style = client.get(url).json()
    assert client.put(url, json={**style, "name": "Курс", "background": "#1F2023"}).is_success
    url = f"{ADMIN}/pages/index"
    version = client.get(url).json()["version"]
    custom = {"version": version, "title": "Курс", "html": legacy_html + "<p>Новости</p>"}
    assert client.put(url, json=custom).is_success
    with session() as db:
        cms.seed_content(db)
        db.commit()
        assert cms.get_page("index", db)["html"] == custom["html"]
        assert cms.get_settings(db)["background"] == "#1F2023"


def test_academy_description_upgrade(editor):
    _, session = editor
    with session() as db:
        settings = db.get(cms.Document, "settings")
        cms._update(settings, description="Курс для сотрудников пунктов выдачи IMPERIAL PVZ.")
        db.commit()
        cms.seed_content(db)
        db.commit()
        assert cms.get_settings(db)["description"] == cms.DEFAULTS["description"]
        cms._update(settings, description="Свой текст об академии")
        db.commit()
        cms.seed_content(db)
        db.commit()
        html = BeautifulSoup(cms.render_page(db, "index"), "html.parser")
        assert html.select_one(".hero-sub").text == "Свой текст об академии"
        assert len(html.select("#about [role=tabpanel]")) == 3


def test_settings_and_catalog(editor):
    client, session = editor
    url = f"{ADMIN}/settings"
    style = client.get(url).json()
    assert client.put(url, json={**style, "accent": "url(https://example.org)"}).status_code == 422
    style.update(name="Новая школа", brand="Пункт 7", description="Пройдите курс", radius=24)
    assert client.put(url, json=style).is_success
    assert client.put(url, json=style).status_code == 409
    assert client.get(f"{ADMIN}/pages/index").json()["title"] == style["name"]

    url = f"{ADMIN}/catalog"
    catalog = client.get(url).json()
    assert catalog["data"] == cms.SOURCE
    intro = catalog["data"]["modules"][0]["lessons"][0]
    intro["slug"] = "missing"
    assert client.put(url, json=catalog).status_code == 422
    intro.update(slug="intro", title="<script>alert(1)</script>")
    assert client.put(url, json=catalog).status_code == 422
    intro["title"] = "Новый заголовок"
    link = catalog["data"]["linkGroups"][0]["items"][0]
    for invalid in ("javascript:alert(1)", 'https://example.com"><script>', "//example.com"):
        link["url"] = invalid
        assert client.put(url, json=catalog).status_code == 422
    link["url"] = "https://example.org/"
    catalog["data"]["shift"].update(opening="10:00", arrival="09:45")
    assert client.put(url, json=catalog).is_success
    assert client.put(url, json=catalog).status_code == 409
    assert client.get(f"{ADMIN}/pages/intro").json()["title"] == intro["title"]
    with session() as db:
        html = BeautifulSoup(cms.render_page(db, "index"), "html.parser")
        assert html.title.text == style["name"]
        assert html.select_one(".logo").text == style["brand"]
        assert html.select_one(".hero-sub").text == style["description"]
        site = cms.get_catalog(db)
        assert site["certificate"]["academy"] == style["name"]
        assert site["salary"]["shiftStart"] == "10:00"
        assert site["salary"]["duties"][0]["title"] == "Приход до 09:45"


@pytest.mark.parametrize("slug", sorted(cms.PAGES))
def test_cleaning_preserves_course_components(slug):
    _, original, _ = cms._template(slug)
    cleaned = cms.CLEANER.clean(original)

    def structure(markup):
        for tag in BeautifulSoup(markup, "html.parser").find_all():
            tag.attrs.pop("rel", None)  # nh3 adds noopener noreferrer to links
            yield tag.name, tag.attrs

    assert list(structure(cleaned)) == list(structure(original))


def test_existing_catalog_gets_editable_practice_without_overwriting_changes(editor):
    client, session = editor
    with session() as db:
        doc = db.get(cms.Document, "catalog")
        doc.data = {key: value for key, value in doc.data.items() if key != "practice"}
        doc.data["modules"][0]["title"] = "Настроенный модуль"
        db.commit()

    url = f"{ADMIN}/catalog"
    catalog = client.get(url).json()
    data = catalog["data"]
    assert data["modules"][0]["title"] == "Настроенный модуль"
    assert data["practice"] == cms.SOURCE["practice"]
    case = data["practice"][0]
    case["answer"] = len(case["replies"]) + 1
    assert client.put(url, json=catalog).status_code == 422
    data["practice"] = []
    assert client.put(url, json=catalog).is_success
    assert client.get(url).json()["data"]["practice"] == []
