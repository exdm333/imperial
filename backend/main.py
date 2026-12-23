import json
import re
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

from . import auth, avatars, cms, state
from .db import ROOT, Base, SessionLocal, cache, engine, get_db


def initialize():
    with SessionLocal.begin() as db:
        # Serialize first boot and .env rotation across application workers.
        db.execute(text("select pg_advisory_xact_lock(86648239)"))
        Base.metadata.create_all(db.connection())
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
app.include_router(avatars.router)
app.include_router(cms.router)
app.include_router(state.router)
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
                "script-src 'self'; connect-src 'self'; worker-src 'none'"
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
        path in ("/", "/admin", "/profile", "/index.html") or path.startswith("/pages/")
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
        user, _ = auth.authenticate(request, db)
    except HTTPException as exc:
        if exc.status_code != 401:
            raise
    else:
        return RedirectResponse("/admin" if user.is_admin else "/", status_code=303)
    config = cms.get_settings(db)
    html = (ROOT / "panel/login.html").read_text()
    values = {key: escape(str(value)) for key, value in config.items()}
    values["logo"] = cms.logo_html(config["brand"], "span")
    values["academy"] = cms.logo_html(config["name"], "span")
    html = re.sub(r"{{(\w+)}}", lambda match: values[match[1]], html)
    return HTMLResponse(html)


def profile_tag(db: Session, user: auth.User, config: dict, slug: str) -> str:
    profile = json.dumps(
        {
            "user": auth.identity(user),
            "state": state.read_state(db, user, slug),
            "site": config,
            "page": slug,
        },
        ensure_ascii=False,
    ).replace("<", "\\u003c")
    return f'<script type="application/json" id="account-data">{profile}</script>'


@app.get("/admin")
def admin_page(db: DB, user: Admin):
    config = cms.get_settings(db)
    html = (ROOT / "panel/admin.html").read_text()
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
    config = cms.get_settings(db)
    html = (ROOT / "panel/profile.html").read_text(encoding="utf-8")
    values = {
        "brand": escape(config["brand"]),
        "logo": cms.logo_html(config["brand"], "span"),
        "search": escape(config["search_label"]),
    }
    html = re.sub(r"{{(\w+)}}", lambda match: values[match[1]], html)
    return member_page(db, user, config, "profile", html)


def member_page(db: Session, user: auth.User, config: dict, slug: str, html: str):
    head = (
        profile_tag(db, user, config, slug)
        + '<link rel="stylesheet" href="/panel/ui.css"><script src="/panel/ui.js"></script>'
        '<link rel="stylesheet" href="/panel/feedback.css">'
        '<script src="/panel/lucide.min.js" defer></script>'
        '<script src="/panel/motion.js" defer></script>'
        '<script src="/panel/feedback.js" defer></script>'
        '<script src="/scripts/session.js?v=cabinet" defer></script>'
        '<link rel="stylesheet" href="/styles/account.css?v=cabinet">'
        '<link rel="stylesheet" href="/panel/motion.css">'
    )
    # Load the shared UI before the deferred course entry point.
    entry = '<script src="'
    return HTMLResponse(html.replace(entry, head + entry, 1))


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
    if filename in {"admin.css", "admin.js", "editor.css", "editor.js"}:
        auth.require_admin(auth.authenticate(request, db)[0])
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
