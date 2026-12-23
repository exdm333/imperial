"""Accounts, revocable PostgreSQL sessions and the administrator's audit log."""

import hashlib
import secrets
import unicodedata
from datetime import UTC, datetime, timedelta
from typing import Annotated

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, SecretStr, StrictBool
from redis.exceptions import RedisError
from sqlalchemy import DateTime, ForeignKey, Index, String, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, Session, mapped_column, relationship, selectinload
from user_agents import parse

from .db import ROOT, Base, cache, get_db, settings

router = APIRouter(prefix="/api")
DB = Annotated[Session, Depends(get_db)]
COOKIE = "__Host-imperial_session" if settings.cookie_secure else "imperial_session"
hasher = PasswordHasher()
# Even an unknown login performs the same password verification.
dummy_hash = hasher.hash(secrets.token_urlsafe(32))


def now():
    return datetime.now(UTC)


class Avatar(Base):
    __tablename__ = "avatars"

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    version: Mapped[str]
    # Lists and page headers only need the version. Read the bytes on image requests.
    image: Mapped[bytes] = mapped_column(deferred=True)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str | None] = mapped_column(String(100))
    login: Mapped[str]
    login_key: Mapped[str] = mapped_column(unique=True)
    password_hash: Mapped[str]
    is_admin: Mapped[bool] = mapped_column(default=False)
    active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    avatar: Mapped[Avatar | None] = relationship()

    __table_args__ = (Index("one_admin", is_admin, unique=True, postgresql_where=is_admin),)


class LoginSession(Base):
    __tablename__ = "login_sessions"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    token_digest: Mapped[str] = mapped_column(unique=True)
    ip: Mapped[str]
    device: Mapped[str]
    user_agent: Mapped[str]
    path: Mapped[str | None]
    login_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    last_activity: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


page_paths = {"/", "/index.html", "/profile", "/news", "/admin"} | {
    "/pages/" + path.name for path in (ROOT / "pages").glob("*.html")
}


class Action(Base):
    __tablename__ = "action_log"

    id: Mapped[int] = mapped_column(primary_key=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    user_id: Mapped[int | None] = mapped_column(ForeignKey(User.id, ondelete="SET NULL"))
    session_id: Mapped[int | None] = mapped_column(ForeignKey(LoginSession.id, ondelete="SET NULL"))
    ip: Mapped[str]
    path: Mapped[str]
    action: Mapped[str]
    detail: Mapped[str]
    source: Mapped[str]
    status: Mapped[str]

    __table_args__ = (
        Index("log_user_order", "user_id", "id"),
        Index("log_action_order", "action", "id"),
    )


def identify(db: Session, request: Request, user_id: int | None, session_id: int | None):
    # The DB session belongs to this request. Never take the actor or IP from a submitted form.
    db.info["actor"] = {
        "user_id": user_id,
        "session_id": session_id,
        "ip": request.client.host if request.client else "unknown",
        "path": request.url.path[:512].replace("\x00", ""),
    }


def record(
    db: Session,
    action: str,
    detail: str = "",
    *,
    path: str | None = None,
    client: bool = False,
    failed: bool = False,
):
    # Use the same transaction as the change so a failed save never appears as successful.
    actor = db.info["actor"].copy()
    if path:
        actor["path"] = path
    db.add(
        Action(
            **actor,
            action=action,
            detail=detail,
            source="client" if client else "server",
            status="failed" if failed else "success",
        )
    )


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid")
    login: str
    password: SecretStr


class UserCreate(Credentials):
    # Older API clients create accounts with only the sign-in credentials.
    name: str | None = None


class UserUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str | None = None
    active: StrictBool | None = None
    password: SecretStr | None = None


class Activity(BaseModel):
    path: str


def normalize(login: str) -> str:
    value = unicodedata.normalize("NFKC", login.strip())
    if not 1 <= len(value) <= 64 or not value.isprintable() or " " in value:
        raise HTTPException(422, "Логин должен содержать от 1 до 64 символов без пробелов.")
    return value


def display_name(name: str) -> str:
    value = unicodedata.normalize("NFC", name.strip())
    if not 1 <= len(value) <= 100 or not value.isprintable():
        raise HTTPException(422, "Введите имя длиной от 1 до 100 символов.")
    return value


def staff_password(password: SecretStr) -> str:
    value = password.get_secret_value()
    if not 8 <= len(value) <= 256 or not value.strip():
        raise HTTPException(422, "Введите пароль длиной от 8 до 256 символов.")
    return hasher.hash(value)


def matches(encoded: str, password: str) -> bool:
    try:
        return hasher.verify(encoded, password)
    except VerifyMismatchError:
        return False


def revoke_all(db: Session, user_id: int):
    at = now()
    db.execute(
        update(LoginSession)
        .where(
            LoginSession.user_id == user_id,
            LoginSession.revoked_at.is_(None),
            LoginSession.expires_at > at,
        )
        .values(revoked_at=at)
    )


def seed_admin(db: Session):
    """Rotate the sole administrator's credentials from settings at startup."""
    login = normalize(settings.admin_login)
    password = settings.admin_password.get_secret_value()
    if not password.strip() or len(password) > 256:
        raise ValueError("Укажите непустой ADMIN_PASSWORD длиной до 256 символов.")
    admin = db.scalar(select(User).where(User.is_admin).with_for_update())
    if db.scalar(select(User.id).where(User.login_key == login.casefold(), ~User.is_admin)):
        raise ValueError("ADMIN_LOGIN уже принадлежит сотруднику. Выберите другой логин.")
    if not admin:
        db.add(
            User(
                login=login,
                login_key=login.casefold(),
                is_admin=True,
                password_hash=hasher.hash(password),
            )
        )
    elif admin.login != login or not matches(admin.password_hash, password):
        admin.login, admin.login_key = login, login.casefold()
        admin.password_hash = hasher.hash(password)
        revoke_all(db, admin.id)
    db.flush()


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def throttle(ip: str, login_key: str):
    # Fixed one-minute windows. Limit both one account and the whole client address.
    epoch = int(now().timestamp())
    prefix = f"imperial:login:{epoch // 60}:{digest(ip)}"
    try:
        pipe = cache.pipeline()
        for key in (prefix, prefix + ":" + digest(login_key)):
            pipe.incr(key).expire(key, 60)
        by_ip, _, by_login, _ = pipe.execute()
    except RedisError:
        raise HTTPException(503, "Вход временно недоступен. Повторите попытку позже.") from None
    if by_ip > 60 or by_login > 10:
        raise HTTPException(
            429,
            "Слишком много попыток. Попробуйте через минуту.",
            headers={"Retry-After": str(60 - epoch % 60)},
        )


def device_name(agent: str) -> str:
    ua = parse(agent)
    label = ua.get_device()
    if label == "Other":
        label = (
            "Планшет"
            if ua.is_tablet
            else "Телефон"
            if ua.is_mobile
            else "Компьютер"
            if ua.is_pc
            else "Устройство"
        )
    return " · ".join(item for item in (label, ua.get_os(), ua.get_browser()) if item != "Other")


def avatar_url(user_id: int, version: str | None):
    return f"/api/avatars/{user_id}?v={version}" if version else None


def identity(user: User, *, include_login: bool = False):
    return {
        "id": user.id,
        "name": user.name,
        **({"login": user.login} if include_login else {}),
        "is_admin": user.is_admin,
        "avatar_url": avatar_url(user.id, user.avatar.version if user.avatar else None),
    }


def close_cookie_session(request: Request, db: Session):
    token = request.cookies.get(COOKIE)
    if token:
        at = now()
        closed = db.execute(
            update(LoginSession)
            .where(
                LoginSession.token_digest == digest(token),
                LoginSession.revoked_at.is_(None),
                LoginSession.expires_at > at,
            )
            .values(revoked_at=at, last_activity=at)
            .returning(LoginSession.user_id, LoginSession.id)
        ).one_or_none()
        if closed:
            identify(db, request, *closed)
            record(db, "logout")


@router.post("/login")
def login(data: Credentials, request: Request, response: Response, db: DB):
    ip = request.client.host if request.client else "unknown"
    key = normalize(data.login).casefold()
    throttle(ip, key)
    password = data.password.get_secret_value()
    # Serialize with password resets so a concurrent reset cannot miss this session.
    user = db.scalar(select(User).where(User.login_key == key).with_for_update())
    if (
        len(password) > 256
        or not matches(user.password_hash if user else dummy_hash, password)
        or not user
        or not user.active
    ):
        identify(db, request, None, None)
        record(db, "login", "Неверные данные или доступ закрыт", failed=True)
        db.commit()
        raise HTTPException(401, "Неверный логин или пароль.")
    if hasher.check_needs_rehash(user.password_hash):
        user.password_hash = hasher.hash(password)
    close_cookie_session(request, db)
    token = secrets.token_urlsafe(32)
    agent = request.headers.get("user-agent", "")[:2048]
    at = now()
    session = LoginSession(
        user_id=user.id,
        token_digest=digest(token),
        ip=ip,
        user_agent=agent,
        device=device_name(agent),
        login_at=at,
        last_activity=at,
        expires_at=at + timedelta(hours=settings.session_hours),
    )
    db.add(session)
    db.flush()
    identify(db, request, user.id, session.id)
    record(db, "login")
    db.commit()
    response.set_cookie(
        COOKIE,
        token,
        max_age=settings.session_hours * 3600,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
    )
    return identity(user)


@router.post("/logout")
def logout(request: Request, response: Response, db: DB):
    close_cookie_session(request, db)
    db.commit()
    response.delete_cookie(COOKIE, secure=settings.cookie_secure, httponly=True)
    return {"ok": True}


def authenticate(request: Request, db: Session):
    token = request.cookies.get(COOKIE)
    record = (
        token
        and db.execute(
            select(User, LoginSession.id)
            .join(LoginSession)
            .where(
                LoginSession.token_digest == digest(token),
                User.active,
                LoginSession.revoked_at.is_(None),
                LoginSession.expires_at > now(),
            )
        ).one_or_none()
    )
    if not record:
        raise HTTPException(401, "Войдите в систему.")
    return record


def touch(db: Session, session_id: int, path: str):
    at = now()
    db.execute(
        update(LoginSession)
        .where(
            LoginSession.id == session_id,
            LoginSession.revoked_at.is_(None),
            LoginSession.last_activity < at,
        )
        .values(last_activity=at, path=path[:512])
    )
    db.commit()


def current_user(request: Request, db: DB) -> User:
    user, session_id = authenticate(request, db)
    identify(db, request, user.id, session_id)
    # Prefetching lessons, search indexing and background API polling are not activity.
    path = request.url.path
    if (
        request.method == "GET"
        and path in page_paths
        and (path != "/admin" or user.is_admin)
        and "prefetch" not in request.headers.get("sec-purpose", "").lower()
        and "prefetch" not in request.headers.get("purpose", "").lower()
        and (
            request.headers.get("sec-fetch-dest") == "document"
            or (
                "sec-fetch-dest" not in request.headers
                and "text/html" in request.headers.get("accept", "")
            )
        )
    ):
        db.info["document"] = True
        record(db, "page_view")
        touch(db, session_id, path)
    return user


def require_admin(user: Annotated[User, Depends(current_user)], db: DB) -> User:
    if not user.is_admin:
        record(db, "access_denied", failed=True)
        db.commit()
        raise HTTPException(403, "Требуются права администратора.")
    return user


@router.get("/me")
def me(user: Annotated[User, Depends(current_user)]):
    return identity(user)


@router.get("/me/profile")
def profile(user: Annotated[User, Depends(current_user)], db: DB):
    return user_info(db, user.id, include_login=False)[0]


@router.post("/activity")
def activity(data: Activity, request: Request, db: DB):
    user, session_id = authenticate(request, db)
    if data.path not in page_paths:
        raise HTTPException(422, "Неизвестная страница.")
    if data.path == "/admin" and not user.is_admin:
        raise HTTPException(403, "Требуются права администратора.")
    touch(db, session_id, data.path)
    return {"ok": True}


admin = APIRouter(prefix="/admin", dependencies=[Depends(require_admin)])


def sessions(db: Session, limit: int, offset: int = 0, user_id: int | None = None):
    stmt = (
        select(LoginSession, User.login, User.name, User.is_admin, User.active, Avatar.version)
        .select_from(LoginSession)
        .join(User)
        .outerjoin(User.avatar)
    )
    if user_id is not None:
        stmt = stmt.where(LoginSession.user_id == user_id)
    stmt = stmt.order_by(LoginSession.login_at.desc(), LoginSession.id.desc())
    at = now()
    return [
        {
            "id": s.id,
            "user_id": s.user_id,
            "login": login,
            "name": name,
            "is_admin": is_admin,
            "avatar_url": avatar_url(s.user_id, version),
            "ip": s.ip,
            "device": s.device,
            "user_agent": s.user_agent,
            "path": s.path,
            "login_at": s.login_at,
            "last_activity": s.last_activity,
            "expires_at": s.expires_at,
            "revoked_at": s.revoked_at,
            "active": enabled and s.revoked_at is None and s.expires_at > at,
        }
        for s, login, name, is_admin, enabled, version in db.execute(
            stmt.offset(offset).limit(limit)
        )
    ]


@admin.get("/sessions")
def session_list(
    db: DB,
    user_id: int | None = None,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    items = sessions(db, limit + 1, offset, user_id)
    return {"has_more": len(items) > limit, "items": items[:limit]}


@admin.post("/sessions/{session_id}/revoke")
def revoke_session(session_id: int, db: DB):
    item = db.get(LoginSession, session_id, with_for_update=True)
    if not item:
        raise HTTPException(404, "Сессия не найдена.")
    if not item.revoked_at and item.expires_at > now():
        item.revoked_at = now()
        record(db, "session_revoke", f"Сессия № {item.id}")
    db.commit()
    return {"ok": True}


def user_info(db: Session, user_id: int | None = None, *, include_login: bool = True):
    stmt = (
        select(
            User,
            func.max(LoginSession.login_at),
            func.max(LoginSession.last_activity),
        )
        .options(selectinload(User.avatar))
        .outerjoin(LoginSession)
        .group_by(User.id)
        .order_by(User.is_admin.desc(), User.login_key)
    )
    if user_id is not None:
        stmt = stmt.where(User.id == user_id)
    return [
        {
            **identity(user, include_login=include_login),
            "active": user.active,
            "created_at": user.created_at,
            "last_login": latest,
            "last_activity": activity_at,
        }
        for user, latest, activity_at in db.execute(stmt)
    ]


@admin.get("/users")
def users(db: DB):
    return user_info(db)


@admin.post("/users", status_code=201)
def create_user(data: UserCreate, db: DB):
    login = normalize(data.login)
    user = User(
        name=display_name(data.name) if data.name is not None else None,
        login=login,
        login_key=login.casefold(),
        password_hash=staff_password(data.password),
    )
    db.add(user)
    record(db, "user_create", user.login)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        record(db, "user_create", "Логин занят", failed=True)
        db.commit()
        raise HTTPException(409, "Этот логин уже занят.") from None
    return user_info(db, user.id)[0]


@admin.patch("/users/{user_id}")
def change_user(user_id: int, data: UserUpdate, db: DB):
    user = db.get(User, user_id, with_for_update=True)
    if not user:
        raise HTTPException(404, "Пользователь не найден.")
    if user.is_admin:
        raise HTTPException(403, "Учётная запись администратора задаётся в .env.")
    if data.password is None and data.active is None and data.name is None:
        raise HTTPException(422, "Укажите имя, пароль или статус пользователя.")
    if data.name is not None:
        name = display_name(data.name)
        if name != user.name:
            user.name = name
            record(db, "name_change", user.login)
    if data.password is not None:
        user.password_hash = staff_password(data.password)
        record(db, "password_change", user.login)
    if data.active is not None and data.active != user.active:
        user.active = data.active
        record(db, "user_enable" if user.active else "user_disable", user.login)
    if data.password is not None or not user.active:
        revoke_all(db, user.id)
    db.commit()
    return user_info(db, user.id)[0]


router.include_router(admin)
