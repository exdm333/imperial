"""Editable course content. HTML shells stay in the application, not in the editor."""

import hashlib
import json
import re
from copy import deepcopy
from functools import lru_cache
from html import escape
from pathlib import Path
from typing import Annotated, Literal
from uuid import uuid4

import nh3
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator
from redis.exceptions import RedisError
from sqlalchemy import JSON, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Mapped, Session, mapped_column

from .auth import record, require_admin
from .db import Base, cache, get_db

router = APIRouter(prefix="/api/admin", dependencies=[Depends(require_admin)])
DB = Annotated[Session, Depends(get_db)]
ROOT = Path(__file__).resolve().parents[1]
PAGES = {
    "index": ROOT / "index.html",
    **{p.stem: p for p in sorted((ROOT / "pages").glob("*.html"))},
}
SOURCE = json.loads(Path(__file__).with_name("catalog.json").read_text(encoding="utf-8"))
LEGACY_HOME_SHA256 = "3bca9463406b776cc406a0e27fccbb85ebdbd5acd9a60344dde18f0fb199cb36"
DEFAULTS = {
    "name": "IMPERIAL ACADEMY",
    "brand": "IMPERIAL PVZ",
    "description": (
        "Обучение для сотрудников IMPERIAL PVZ. Узнайте, как принять поставку, "
        "выдать заказ и оформить возврат."
    ),
    "login_heading": "Вход в систему",
    "login_hint": "Введите данные, которые вам выдал администратор.",
    "login_button": "Войти",
    "site_badge": "Текущее занятие",
    "progress_label": "Ваш прогресс",
    "start_label": "Начать обучение",
    "continue_label": "Продолжить",
    "search_label": "Найти ответ…",
    "nav_modules": "Модули",
    "nav_reference": "Справочник",
    "nav_tools": "Инструменты",
    "footer_text": "Обучение и справочник для сотрудников пунктов выдачи IMPERIAL PVZ.",
    "footer_note": "",
    "light_background": "#FFFFFF",
    "accent": "#E4B54A",
    "background": "#09090B",
    "theme": "dark",
    "font": "system",
    "radius": 10,
}


class Document(Base):
    __tablename__ = "cms_documents"

    key: Mapped[str] = mapped_column(primary_key=True)
    data: Mapped[dict] = mapped_column(JSON)
    version: Mapped[int] = mapped_column(default=1)
    # A new immutable key on each publication also isolates separate DB instances.
    cache_id: Mapped[str] = mapped_column(default=lambda: uuid4().hex, onupdate=lambda: uuid4().hex)


# Some existing widgets interpolate names in text and quoted attributes.
Text = Annotated[str, Field(pattern=r'^[^<>"\x00]*$', max_length=4000)]
Title = Annotated[Text, Field(min_length=1, max_length=200)]
Name = Annotated[Title, Field(max_length=100)]
Key = Annotated[str, Field(pattern=r"^[a-zA-Z0-9_-]{1,100}$")]
Color = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]
Time = Annotated[str, Field(pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")]
Percent = Annotated[float, Field(ge=0, le=100)]
Url = Annotated[
    str,
    Field(
        max_length=2048,
        pattern=r'^(?:https?://[^/\s<>"\\]+[^\s<>"\\]*|tel:\+?[0-9][0-9 ().-]*|mailto:[^\s<>"@]+@[^\s<>"@]+)$',
    ),
]


class Form(BaseModel):
    model_config = ConfigDict(
        extra="forbid", strict=True, allow_inf_nan=False, str_strip_whitespace=True
    )


class SettingsEdit(Form):
    version: int
    name: Name
    brand: Name
    description: Annotated[Text, Field(min_length=1, max_length=500)]
    login_heading: Name
    login_hint: Title
    login_button: Name
    site_badge: Name
    progress_label: Name
    start_label: Name
    continue_label: Name
    search_label: Name
    nav_modules: Name
    nav_reference: Name
    nav_tools: Name
    footer_text: Text
    footer_note: Text
    light_background: Color
    accent: Color
    background: Color
    theme: Literal["auto", "dark", "light"]
    font: Literal["system", "serif", "sans"]
    radius: int = Field(ge=0, le=40)


class PageEdit(Form):
    version: int
    title: Title
    html: str = Field(min_length=1, max_length=500_000)


class Shift(Form):
    arrival: Time
    opening: Time
    returns: Time


class Lesson(Form):
    slug: Key
    title: Title
    minutes: int = Field(ge=0, le=1440)
    description: Text = ""
    type: Literal["quiz", "lesson"] = "lesson"


class Module(Form):
    id: Key
    title: Title
    description: Text
    lessons: list[Lesson] = Field(min_length=1)


class Reference(Form):
    slug: Key
    title: Title
    description: Text
    icon: Key


class Section(Form):
    title: Title
    pages: list[Reference]


class Link(Form):
    title: Title
    url: Url


class LinkGroup(Form):
    id: Key
    title: Title
    items: list[Link]


class Contact(Form):
    title: Title
    text: Text
    url: Url | None = None


class Message(Form):
    title: Title
    text: Text
    type: Literal["success", "warning", "danger", "info", "lock"] = "info"
    icon: Key | None = None
    confirm: Text | None = None
    cancel: Text | None = None
    action: Text | None = None


class AnnouncementLink(Form):
    label: Title
    href: Annotated[str, Field(pattern=r"^(?:pages/)?[\w-]+\.html(?:#[\w-]+)?$")]


class Announcement(Message):
    id: Key
    until: Annotated[str, Field(pattern=r"^\d{4}-\d{2}-\d{2}$")] | None = None
    pages: Literal["all", "home"] = "all"
    link: AnnouncementLink | None = None


class Location(Form):
    title: Title
    rate: float = Field(ge=0)


class Duty(Form):
    id: Key
    title: Title
    hint: Text = ""
    percent: Percent


class Schedule(Form):
    id: Key
    title: Title
    work: int = Field(ge=1, le=365)
    rest: int = Field(ge=0, le=365)


class Salary(Form):
    rate: float = Field(ge=0)
    points: list[Location]
    shiftHours: float = Field(gt=0, le=24)
    shiftStart: Time
    tax: Percent
    duties: list[Duty]
    schedules: list[Schedule] = Field(min_length=1)


class Praise(Form):
    threshold: Percent = Field(alias="from")
    title: Title
    text: Text


class Certificate(Form):
    slug: Literal["certificate"]
    title: Title
    academy: Title
    program: Text
    issuer: Title
    signer: Title
    praise: list[Praise] = Field(min_length=1)


class PracticeCase(Form):
    quote: Title
    replies: list[Title] = Field(min_length=2, max_length=6)
    answer: int = Field(ge=1)
    why: Title

    @model_validator(mode="after")
    def check_answer(self):
        if self.answer > len(self.replies):
            raise ValueError("Укажите номер одного из вариантов ответа.")
        return self


class Catalog(Form):
    shift: Shift
    passPercent: int = Field(ge=1, le=100)
    modules: list[Module]
    reference: Section
    tools: Section
    linkGroups: list[LinkGroup]
    contacts: list[Contact]
    messages: dict[Key, Message]
    salary: Salary
    certificate: Certificate
    announcements: list[Announcement]
    practice: list[PracticeCase] = Field(max_length=100)


class CatalogEdit(Form):
    version: int
    data: Catalog


# Limit editable markup to course components. Do not allow arbitrary scripts,
# forms, external CSS, SVG links or event handlers, even from an admin account.
def _attribute(tag: str, attr: str, value: str) -> str | None:
    if attr.startswith("data-") and any(c in value for c in '<>"'):
        return None  # some quiz labels are reused as HTML
    if attr == "src" and not re.fullmatch(r"(?:\.\./|/)?assets/[\w./-]+", value):
        return None
    if attr == "fill" and not re.fullmatch(r"url\(#[\w-]+\)|none|currentColor|#[\da-fA-F]+", value):
        return None
    return value


CLEANER = nh3.Cleaner(
    tags={
        "a",
        "b",
        "blockquote",
        "br",
        "button",
        "code",
        "dd",
        "details",
        "div",
        "dl",
        "dt",
        "em",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "hr",
        "i",
        "img",
        "input",
        "label",
        "li",
        "ol",
        "p",
        "pre",
        "section",
        "small",
        "span",
        "strong",
        "sub",
        "summary",
        "sup",
        "table",
        "tbody",
        "td",
        "textarea",
        "th",
        "thead",
        "tr",
        "u",
        "ul",
        "svg",
        "circle",
        "defs",
        "ellipse",
        "g",
        "line",
        "path",
        "radialGradient",
        "rect",
        "stop",
    },
    attributes={
        "*": {"class", "id", "title", "hidden", "role"},
        "a": {"href", "target"},
        "img": {"alt", "src", "width", "height", "loading", "decoding"},
        "input": {"value", "checked", "autocomplete", "inputmode", "maxlength", "placeholder"},
        "textarea": {"autocapitalize", "autocomplete", "placeholder", "rows", "spellcheck"},
        "td": {"colspan", "rowspan"},
        "th": {"colspan", "rowspan"},
        "svg": {"viewBox", "focusable", "preserveAspectRatio"},
        "circle": {"cx", "cy", "r", "fill"},
        "ellipse": {"cx", "cy", "rx", "ry"},
        "path": {"d"},
        "rect": {"width", "height", "rx", "x", "y"},
        "line": {"x1", "y1", "x2", "y2"},
        "stop": {"offset", "stop-opacity"},
        "g": {"transform"},
    },
    tag_attribute_values={
        "button": {"type": {"button"}},
        "input": {
            "type": {"radio", "checkbox", "text", "number"},
            "name": {"barcode-format", "barcode-height", "barcode-label"},
        },
    },
    generic_attribute_prefixes={"data-", "aria-"},
    attribute_filter=_attribute,
    url_schemes={"http", "https", "tel", "mailto"},
)


def _entries(catalog):
    for module in catalog["modules"]:
        for lesson in module["lessons"]:
            yield lesson, module["title"]
    for part in ("reference", "tools"):
        for page in catalog[part]["pages"]:
            yield page, catalog[part]["title"]
    yield catalog["certificate"], "Сертификат"


@lru_cache(maxsize=len(PAGES))
def _template(slug: str) -> tuple[str, str, str]:
    # Only read known paths from the application. An API slug is never a filename.
    if slug not in PAGES:
        raise HTTPException(404, "Страница не найдена")
    source = PAGES[slug].read_text(encoding="utf-8")
    section = "main" if slug in {"index", "certificate"} else "article"
    region = re.search(rf"<{section}\b[^>]*>(.*?)</{section}>", source, re.DOTALL)
    if region is None:
        raise ValueError(f"В {slug} нет элемента {section}")
    return source[: region.start(1)], region[1].strip(), source[region.end(1) :]


def seed_content(db: Session):
    """Import once per document. New releases never replace admin edits."""
    # Refresh the original home layout on existing installations, including
    # those with a renamed site. Never replace an edited HTML document.
    home = db.get(Document, "page:index")
    if home and hashlib.sha256(home.data["html"].encode()).hexdigest() == LEGACY_HOME_SHA256:
        _update(home, html=_template("index")[1])
    settings = db.get(Document, "settings")
    if settings and settings.version == 1 and settings.data.get("background") == "#1F2023":
        _update(settings, **DEFAULTS)
    elif settings and settings.data.get("description") == (
        "Курс для сотрудников пунктов выдачи IMPERIAL PVZ."
    ):
        _update(settings, description=DEFAULTS["description"])

    existing = set(db.scalars(select(Document.key)))
    data = {"settings": DEFAULTS, "catalog": SOURCE}
    catalog = db.get(Document, "catalog")
    entries = {
        item["slug"]: (item["title"], group)
        for item, group in _entries(catalog.data if catalog else SOURCE)
    }
    for slug in PAGES:
        key = "page:" + slug
        if key in existing:
            continue
        header, html, _ = _template(slug)
        title = re.search(r"<title>(.*?)</title>", header)[1].removesuffix(" — IMPERIAL PVZ")
        title, group = entries.get(slug, (title, "Сайт" if slug == "index" else "Другие страницы"))
        data[key] = {"title": title, "group": group, "html": html}
    rows = [{"key": key, "data": value} for key, value in data.items() if key not in existing]
    if rows:
        db.execute(insert(Document).values(rows).on_conflict_do_nothing())


def _read(db: Session, key: str) -> dict:
    # Only a small indexed identifier is read on a cache hit. Once a new version
    # commits, its readers cannot hit stale data populated by an older request.
    token = db.scalar(select(Document.cache_id).where(Document.key == key))
    if token is None:
        raise HTTPException(404, "Страница не найдена")
    cache_key = f"imperial:cms:{token}"
    try:
        cached = cache.get(cache_key)
        if cached:
            return json.loads(cached)
    except RedisError:
        pass
    doc = db.get(Document, key)
    result = {**doc.data, "version": doc.version}
    if doc.cache_id == token:
        try:
            cache.setex(cache_key, 600, json.dumps(result, ensure_ascii=False))
        except RedisError:
            pass
    return result


def _lock(db: Session, key: str, version: int | None = None) -> Document:
    doc = db.get(Document, key, with_for_update=True, populate_existing=True)
    if not doc:
        raise HTTPException(404, "Страница не найдена")
    if version is not None and doc.version != version:
        raise HTTPException(409, "Данные уже изменены. Обновите страницу перед сохранением.")
    return doc


def _update(doc: Document, **fields):
    doc.data = {**doc.data, **fields}
    doc.version += 1


def _renamed(html: str, old: str, title: str) -> str:
    if title != old:
        return html.replace(f"<h1>{escape(old)}</h1>", f"<h1>{escape(title)}</h1>", 1)
    return html


def _without_progress_reset(html: str) -> str:
    return re.sub(
        r"<button\b[^>]*\sdata-progress-reset\b[^>]*>.*?</button\s*>",
        "",
        html,
        flags=re.IGNORECASE | re.DOTALL,
    )


def _draft(slug: str, body: PageEdit, original: dict) -> str:
    html = body.html if body.html == original["html"] else CLEANER.clean(body.html).strip()
    if not html:
        raise HTTPException(422, "Добавьте содержимое страницы.")
    if slug == "index" and len(body.title) > 100:
        raise HTTPException(422, "Название сайта не должно превышать 100 символов.")
    return _renamed(_without_progress_reset(html), original["title"], body.title)


@router.get("/pages")
def list_pages(db: DB):
    results = db.execute(
        select(
            Document.key,
            Document.data["title"].as_string(),
            Document.data["group"].as_string(),
        )
        .where(Document.key.startswith("page:"))
        .order_by(Document.key)
    )
    return [{"slug": key[5:], "title": title, "group": group} for key, title, group in results]


@router.get("/pages/{slug}")
def get_page(slug: str, db: DB):
    page = _read(db, "page:" + slug)
    # Previously published CMS pages can still contain the retired control.
    page["html"] = _without_progress_reset(page["html"])
    return {"slug": slug, **page}


@router.put("/pages/{slug}")
def edit_page(slug: str, body: PageEdit, db: DB):
    # Consistent lock order across page, settings and catalog writers.
    master = _lock(db, "settings" if slug == "index" else "catalog")
    doc = _lock(db, "page:" + slug, body.version)
    html = _draft(slug, body, doc.data)
    if body.title != doc.data["title"]:
        if slug == "index":
            _update(master, name=body.title)
        else:
            catalog = deepcopy(master.data)
            for item, _ in _entries(catalog):
                if item["slug"] == slug:
                    item["title"] = body.title
                    _update(master, **catalog)
                    break
    _update(doc, title=body.title, html=html)
    result = {"slug": slug, **doc.data, "version": doc.version}
    record(db, "page_edit", slug)
    db.commit()
    return result


@router.get("/settings")
def get_settings(db: DB) -> dict:
    return {**DEFAULTS, **_read(db, "settings")}


@router.put("/settings")
def edit_settings(body: SettingsEdit, db: DB):
    settings = _lock(db, "settings", body.version)
    if body.name != settings.data["name"]:
        _update(_lock(db, "page:index"), title=body.name)
    _update(settings, **body.model_dump(exclude={"version"}))
    result = {**settings.data, "version": settings.version}
    record(db, "settings_edit")
    db.commit()
    return result


@router.get("/catalog")
def read_catalog(db: DB):
    data = _read(db, "catalog")
    # Older databases have no practice section. Preserve an explicitly empty list.
    data.setdefault("practice", SOURCE["practice"])
    for key in ("resetProgress", "progressReset"):
        data["messages"].pop(key, None)
    return {"version": data.pop("version"), "data": data}


def _update_shift_defaults(old_shift: dict, data: dict):
    """Keep the original calculator defaults tied to the shift, unless customized."""
    shift, salary = data["shift"], data["salary"]
    if salary["shiftStart"] == old_shift["opening"]:
        salary["shiftStart"] = shift["opening"]
    defaults = {"arrive": ("Приход до ", "arrival"), "returns": ("Сбор возвратов до ", "returns")}
    for duty in salary["duties"]:
        if duty["id"] in defaults:
            prefix, field = defaults[duty["id"]]
            if duty["title"] == prefix + old_shift[field]:
                duty["title"] = prefix + shift[field]


@router.put("/catalog")
def edit_catalog(body: CatalogEdit, db: DB):
    doc = _lock(db, "catalog", body.version)
    data = body.data.model_dump(exclude_unset=True, by_alias=True)
    entries = list(_entries(data))
    before = {item["slug"]: (item, group) for item, group in _entries(doc.data)}
    slugs = [item["slug"] for item, _ in entries]
    if len(set(slugs)) != len(slugs) or set(slugs) != set(before):
        raise HTTPException(422, "Сохраните все исходные адреса страниц (slug) без повторений.")
    if not SOURCE["messages"].keys() <= data["messages"].keys():
        raise HTTPException(422, "Нельзя удалять системные уведомления.")
    _update_shift_defaults(doc.data["shift"], data)
    for item, group in entries:
        slug = item["slug"]
        old, old_group = before[slug]
        if old.get("type", "lesson") != item.get("type", "lesson") or ("icon" in old) != (
            "icon" in item
        ):
            raise HTTPException(422, f"Нельзя менять тип страницы {slug}.")
        if (item["title"], group) != (old["title"], old_group):
            page = _lock(db, "page:" + slug)
            html = _renamed(page.data["html"], page.data["title"], item["title"])
            _update(page, title=item["title"], group=group, html=html)
    _update(doc, **data)
    result = {"data": data, "version": doc.version}
    record(db, "catalog_edit")
    db.commit()
    return result


def _brand(text: str, settings: dict) -> str:
    return re.sub(
        r"IMPERIAL (?:ACADEMY|PVZ)",
        lambda m: settings["name" if m[0] == DEFAULTS["name"] else "brand"],
        text,
    )


def get_catalog(db: Session, settings: dict | None = None) -> dict:
    settings = settings or get_settings(db)
    catalog = read_catalog(db)["data"]
    for module in catalog["modules"]:
        module["description"] = _brand(module["description"], settings)
    cert = catalog["certificate"]
    for field in ("academy", "issuer", "program"):
        cert[field] = _brand(cert[field], settings)
    return catalog


def logo_html(name: str, tag: str) -> str:
    parts = escape(name).rsplit(" ", 1)
    if len(parts) == 1:
        return parts[0]
    return f"{parts[0]} <{tag}>{parts[1]}</{tag}>"


def render_page(
    db: Session, slug: str, settings: dict | None = None, draft: PageEdit | None = None
) -> str:
    header, _, footer = _template(slug)
    page = get_page(slug, db)
    settings = settings or get_settings(db)
    if draft:
        page = {"title": draft.title, "html": _draft(slug, draft, page)}
    name = settings["name"]
    brand = settings["brand"]
    text = {key: escape(settings[key]) for key in ("name", "brand")}
    html = _brand(header + page["html"] + footer, text)
    html = html.replace("IMPERIAL <span>PVZ</span>", logo_html(brand, "span"))
    title = name if slug == "index" else f"{page['title']} — {brand}"
    html = re.sub(r"<title>.*?</title>", lambda m: f"<title>{escape(title)}</title>", html, count=1)
    if slug == "index":
        heading = "IMPERIAL <em>Academy</em>" if name == DEFAULTS["name"] else logo_html(name, "em")
        description = escape(_brand(settings["description"], settings))
        html = html.replace("База знаний", escape(settings["site_badge"]), 1)
        html = html.replace("Ваш прогресс", escape(settings["progress_label"]), 1)
        html = html.replace("Найти ответ…", escape(settings["search_label"]), 1)
        html = html.replace("IMPERIAL<em>Academy</em>", heading)
        html = re.sub(
            r'<p class="hero-sub">.*?</p>',
            lambda m: f'<p class="hero-sub">{description}</p>',
            html,
            count=1,
        )
        html = re.sub(
            r'<meta name="description" content=".*?">',
            lambda m: f'<meta name="description" content="{description}">',
            html,
            count=1,
        )
    return html


def preview_page(db: Session, slug: str, draft: PageEdit) -> tuple[str, dict, dict]:
    """Render the prospective publication, including its menu, without DB writes."""
    settings = get_settings(db)
    if slug == "index":
        settings["name"] = draft.title
    html = render_page(db, slug, settings, draft)
    catalog = get_catalog(db, settings)
    for item, _ in _entries(catalog):
        if item["slug"] == slug:
            item["title"] = draft.title
            break
    return html, settings, catalog
