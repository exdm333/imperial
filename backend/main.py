import json
import re
import secrets
from contextlib import asynccontextmanager
from html import escape
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import (
    FileResponse,
    HTMLResponse,
    JSONResponse,
    RedirectResponse,
    Response,
)
from sqlalchemy import text
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException as StarletteError
from starlette.staticfiles import StaticFiles

from . import audit, auth, avatars, cms, games, news, progress, state
from .db import ROOT, Base, SessionLocal, cache, engine, get_db


def initialize():
    with SessionLocal.begin() as db:
        # Serialize first boot and .env rotation across application workers.
        db.execute(text("select pg_advisory_xact_lock(86648239)"))
        Base.metadata.create_all(db.connection())
        # PostgreSQL create_all leaves tables from earlier versions intact.
        db.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS name VARCHAR(100)"))
        auth.seed_admin(db)
        cms.seed_content(db)


@asynccontextmanager
async def lifespan(app):
    await run_in_threadpool(initialize)
    yield
    cache.close()
    engine.dispose()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(auth.router)
app.include_router(audit.router)
app.include_router(avatars.router)
app.include_router(cms.router)
app.include_router(news.router)
app.include_router(state.router)
app.include_router(progress.router)
DB = Annotated[Session, Depends(get_db)]
Member = Annotated[auth.User, Depends(auth.current_user)]
Admin = Annotated[auth.User, Depends(auth.require_admin)]


@app.middleware("http")
async def security(request: Request, call_next):
    # Simple cross-origin forms cannot send this custom header. No CORS grants.
    if request.method not in {"GET", "HEAD", "OPTIONS"} and (
        request.headers.get("x-requested-with") != "fetch"
        or request.headers.get("sec-fetch-site") not in {None, "same-origin"}
    ):
        return JSONResponse({"detail": "Запрос отклонён."}, 403)
    response = await call_next(request)
    # A sandboxed srcdoc inherits /admin's CSP. Only the authenticated editor
    # can authorize its offline copies of the course scripts and fonts.
    nonce = getattr(request.state, "preview_nonce", None)
    preview_policy = f" 'nonce-{nonce}'; font-src 'self' data:" if nonce else ""
    response.headers.update(
        {
            "Cache-Control": response.headers.get("Cache-Control", "private, no-store"),
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "same-origin",
            "X-Frame-Options": "DENY",
            "Cross-Origin-Resource-Policy": "same-origin",
            "Content-Security-Policy": (
                "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; "
                "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; form-action 'self'; "
                f"script-src 'self'{preview_policy}; connect-src 'self'; worker-src 'none'"
            ),
        }
    )
    return response


@app.exception_handler(RequestValidationError)
async def validation_error(request, exc):
    # Never echo passwords from invalid request bodies.
    return JSONResponse({"detail": "Проверьте заполнение полей."}, 422)


@app.exception_handler(StarletteError)
async def error(request, exc):
    path = request.url.path
    if exc.status_code == 401 and (
        path in ("/", "/admin", "/profile", "/news", "/index.html") or path.startswith("/pages/")
    ):
        return RedirectResponse("/login", status_code=303)
    if exc.status_code == 403 and path == "/admin":
        return RedirectResponse("/", status_code=303)
    return JSONResponse({"detail": exc.detail}, exc.status_code, headers=exc.headers)


@app.get("/health")
def health(db: DB):
    db.execute(text("select 1"))
    cache.ping()
    return {"ok": True}


@app.get("/sw.js")
def retire_worker():
    return FileResponse(ROOT / "sw.js", media_type="application/javascript")


@app.get("/login")
def login_page(request: Request, db: DB):
    try:
        auth.authenticate(request, db)
    except HTTPException as exc:
        if exc.status_code != 401:
            raise
    else:
        return RedirectResponse("/", status_code=303)
    config = cms.get_settings(db)
    html = (ROOT / "panel/login.html").read_text()
    values = {key: escape(str(value)) for key, value in config.items()}
    values["logo"] = cms.logo_html(config["brand"], "span")
    values["academy"] = cms.logo_html(config["name"], "span")
    html = re.sub(r"{{(\w+)}}", lambda match: values[match[1]], html)
    return HTMLResponse(html)


def account_tag(data: dict) -> str:
    profile = json.dumps(data, ensure_ascii=False).replace("<", "\\u003c")
    return f'<script type="application/json" id="account-data">{profile}</script>'


def profile_tag(db: Session, user: auth.User, config: dict, slug: str, html: str = "") -> str:
    values = state.read_state(db, user, slug)
    return account_tag(
        {
            "user": auth.identity(user, include_login=slug == "admin"),
            "unread_news": news.unread_count(db, user.id),
            "state": values,
            **progress.open_lesson(db, slug, html, values),
            "site": config,
            "page": slug,
        }
    )


@app.get("/admin")
def admin_page(db: DB, user: Admin, request: Request):
    config = cms.get_settings(db)
    html = (ROOT / "panel/admin.html").read_text()
    request.state.preview_nonce = secrets.token_urlsafe(24)
    html = html.replace("{{preview_nonce}}", request.state.preview_nonce, 1)
    return HTMLResponse(
        html.replace("<head>", "<head>" + profile_tag(db, user, config, "admin"), 1)
    )


@app.get("/scripts/site-data.js")
def catalog(db: DB, user: Member):
    return Response(
        "globalThis.SITE = " + json.dumps(cms.get_catalog(db), ensure_ascii=False) + ";",
        media_type="application/javascript",
    )


def course_page(db: Session, user: auth.User, slug: str):
    config = cms.get_settings(db)
    html = cms.render_page(db, slug, config)
    return member_page(db, user, config, slug, html)


@app.get("/profile")
def profile_page(db: DB, user: Member):
    return account_page(db, user, "profile")


@app.get("/news")
def news_page(db: DB, user: Member):
    return account_page(db, user, "news")


def account_page(db: Session, user: auth.User, page: str):
    config = cms.get_settings(db)
    html = (ROOT / "panel" / f"{page}.html").read_text(encoding="utf-8")
    values = {
        "brand": escape(config["brand"]),
        "logo": cms.logo_html(config["brand"], "span"),
        "search": escape(config["search_label"]),
    }
    html = re.sub(r"{{(\w+)}}", lambda match: values[match[1]], html)
    return member_page(db, user, config, page, html)


SESSION_SCRIPTS = (
    '<script src="/scripts/session.js?v=study" defer></script>'
    '<script src="/scripts/events.js?v=study" defer></script>'
)


def member_page(db: Session, user: auth.User, config: dict, slug: str, html: str):
    profile = profile_tag(db, user, config, slug, html)
    return HTMLResponse(course_html(html, profile, SESSION_SCRIPTS))


def course_html(html: str, profile: str, scripts: str) -> str:
    head = (
        profile + '<link rel="stylesheet" href="/panel/ui.css"><script src="/panel/ui.js"></script>'
        '<link rel="stylesheet" href="/panel/feedback.css">'
        '<script src="/panel/lucide.min.js" defer></script>'
        '<script src="/panel/motion.js" defer></script>'
        '<script src="/panel/feedback.js" defer></script>'
        + scripts
        + '<script src="/scripts/account.js?v=read-sync" defer></script>'
        '<link rel="stylesheet" href="/styles/account.css?v=unread">'
        '<link rel="stylesheet" href="/panel/motion.css">'
    )
    # Load the shared UI before the deferred course entry point.
    entry = '<script src="'
    html = re.sub(
        r'(src="(?:\.\./|/)?scripts/main\.js)(?:\?[^"]*)?"', r'\1?v=study"', html, count=1
    )
    return html.replace(entry, head + entry, 1)


@app.post("/api/admin/pages/{slug}/preview")
def preview(slug: str, draft: cms.PageEdit, db: DB, user: Admin):
    html, config, catalog = cms.preview_page(db, slug, draft)
    profile = account_tag(
        {
            "preview": True,
            "games": games.generate(html),
            "page": slug,
            "site": config,
            "catalog": catalog,
            "user": {"id": 0, "name": None, "is_admin": False, "avatar_url": None},
            "state": {},
        }
    )
    scripts = '<script src="/scripts/preview.js" defer></script>'
    return {"html": course_html(html, profile, scripts)}


@app.get("/")
@app.get("/index.html")
def home(db: DB, user: Member):
    return course_page(db, user, "index")


@app.get("/pages/{slug}.html")
def page(slug: str, db: DB, user: Member):
    return course_page(db, user, slug)


@app.get("/assets/favicon.svg")
def favicon():
    return FileResponse(ROOT / "assets/favicon.svg")


@app.get("/panel/{filename}")
def panel_file(filename: str, request: Request, db: DB):
    if filename in {"access.webp", "shackle.webp"}:
        return FileResponse(
            ROOT / "panel" / filename,
            media_type="image/webp",
            headers={"Cache-Control": "public, max-age=300"},
        )
    if filename in {"admin.css", "admin.js", "editor.css", "editor.js", "preview.js", "news.js"}:
        auth.require_admin(auth.current_user(request, db), db)
    elif filename not in {
        "feedback.css",
        "feedback.js",
        "login.css",
        "login.js",
        "scene.js",
        "lucide.min.js",
        "motion.css",
        "motion.js",
        "ui.css",
        "ui.js",
        "inter-cyrillic.woff2",
        "inter-latin.woff2",
    }:
        raise HTTPException(404)
    return FileResponse(ROOT / "panel" / filename)


# Separate roots prevent traversal to .env, source templates and application code.
files = {name: StaticFiles(directory=ROOT / name) for name in ("styles", "assets", "scripts")}


@app.get("/{folder}/{path:path}")
async def static_file(folder: str, path: str, request: Request, user: Member):
    if folder not in files:
        raise HTTPException(404)
    response = await files[folder].get_response(path, request.scope)
    # The slim container has no system MIME database for WebP.
    if folder == "assets" and path.endswith(".webp"):
        response.headers["Content-Type"] = "image/webp"
    if folder in {"styles", "scripts"} or (folder == "assets" and path.startswith("store/")):
        response.headers["Cache-Control"] = "private, max-age=300"
    return response
