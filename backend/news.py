"""News feed for signed-in staff. Drafts are available only in the admin API."""

from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import (
    DateTime,
    ForeignKey,
    Index,
    exists,
    func,
    literal,
    select,
    tuple_,
)
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Mapped, Session, mapped_column

from .auth import DB, User, current_user, now, record, require_admin
from .db import Base

PostId = Annotated[int, Path(ge=1, le=2**31 - 1)]
Member = Annotated[User, Depends(current_user)]
router = APIRouter(prefix="/api")
admin = APIRouter(prefix="/admin/news", dependencies=[Depends(require_admin)])


class Post(Base):
    __tablename__ = "news_posts"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str]
    body: Mapped[str]
    pinned: Mapped[bool]
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    version: Mapped[int] = mapped_column(default=1)

    __table_args__ = (Index("news_feed", "pinned", "published_at", "id"),)


class NewsRead(Base):
    __tablename__ = "news_reads"
    user_id: Mapped[int] = mapped_column(ForeignKey(User.id, ondelete="CASCADE"), primary_key=True)
    post_id: Mapped[int] = mapped_column(
        ForeignKey(Post.id, ondelete="CASCADE"), primary_key=True, index=True
    )
    # Pinning or editing retains the publication, withdrawing and republishing replaces it.
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), primary_key=True)


class Publication(BaseModel):
    id: int = Field(strict=True, ge=1, le=2**31 - 1)
    published_at: AwareDatetime


class ReadBatch(BaseModel):
    account: int = Field(strict=True)
    items: list[Publication] = Field(min_length=1, max_length=100)


class Story(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)
    title: str = Field(min_length=1, max_length=160, pattern=r"^[^\x00\r\n]+$")
    body: str = Field(min_length=1, max_length=12000, pattern=r"^[^\x00]+$")
    pinned: bool = False
    published: bool = False


class Edit(Story):
    version: int = Field(ge=1)


def article(post: Post) -> dict:
    return {
        "id": post.id,
        "title": post.title,
        "body": post.body,
        "pinned": post.pinned,
        "published_at": post.published_at,
    }


def editing(post: Post) -> dict:
    return {**article(post), "version": post.version, "updated_at": post.updated_at}


def unread(user_id: int):
    return ~exists().where(
        NewsRead.user_id == user_id,
        NewsRead.post_id == Post.id,
        NewsRead.published_at == Post.published_at,
    )


def unread_count(db: Session, user_id: int) -> int:
    return db.scalar(
        select(func.count(Post.id)).where(Post.published_at.is_not(None), unread(user_id))
    )


@router.get("/news/unread")
def count(db: DB, user: Member):
    return {"account": user.id, "unread_news": unread_count(db, user.id)}


@router.post("/news/read")
def mark_read(data: ReadBatch, db: DB, user: Member):
    if data.account != user.id:
        raise HTTPException(409, "Аккаунт изменился. Обновите страницу.")
    # Match the exact publication shown to this reader, even for requests from stale tabs.
    keys = [(item.id, item.published_at) for item in data.items]
    publications = (
        select(literal(user.id), Post.id, Post.published_at)
        .where(tuple_(Post.id, Post.published_at).in_(keys))
        .order_by(Post.id)
        .with_for_update(read=True)
    )
    db.execute(
        insert(NewsRead)
        .from_select(["user_id", "post_id", "published_at"], publications)
        .on_conflict_do_nothing()
    )
    db.commit()
    return {"unread_news": unread_count(db, user.id)}


@router.get("/news")
def feed(db: DB, user: Member, offset: int = Query(0, ge=0, le=2**31 - 1)):
    size = 12
    posts = db.execute(
        select(Post, unread(user.id))
        .where(Post.published_at.is_not(None))
        .order_by(Post.pinned.desc(), Post.published_at.desc(), Post.id.desc())
        .offset(offset)
        .limit(size + 1)
    ).all()
    return {
        "items": [{**article(p), "unread": is_unread} for p, is_unread in posts[:size]],
        "has_more": len(posts) > size,
        "unread_news": unread_count(db, user.id),
    }


@admin.get("")
def posts(
    db: DB,
    status: Literal["all", "published", "draft"] = "all",
    offset: int = Query(0, ge=0, le=2**31 - 1),
):
    size = 20
    query = select(Post)
    if status == "published":
        query = query.where(Post.published_at.is_not(None))
    elif status == "draft":
        query = query.where(Post.published_at.is_(None))
    rows = db.scalars(
        query.order_by(Post.updated_at.desc(), Post.id.desc()).offset(offset).limit(size + 1)
    ).all()
    return {
        "items": [
            {
                "id": p.id,
                "title": p.title,
                "pinned": p.pinned,
                "published_at": p.published_at,
                "updated_at": p.updated_at,
            }
            for p in rows[:size]
        ],
        "has_more": len(rows) > size,
        "size": size,
    }


def find(db: DB, post_id: int, version: int | None = None) -> Post:
    post = db.get(Post, post_id, with_for_update=version is not None)
    if post is None:
        raise HTTPException(404, "Новость не найдена.")
    if version is not None and version != post.version:
        raise HTTPException(
            409, "Новость уже изменена. Скопируйте свои правки и обновите страницу."
        )
    return post


def save(db: DB, post: Post, data: Story) -> dict:
    action = "news_edit" if post.id else "news_create"
    post.title = data.title
    post.body = data.body
    post.pinned = data.pinned
    post.updated_at = now()
    if data.published and not post.published_at:
        post.published_at = post.updated_at
        action = "news_publish"
    elif not data.published and post.published_at:
        post.published_at = None
        action = "news_withdraw"
    db.add(post)
    db.flush()
    record(db, action, f"Новость № {post.id}")
    result = editing(post)
    db.commit()
    return result


@admin.post("", status_code=201)
def create(data: Story, db: DB):
    return save(db, Post(), data)


@admin.get("/{post_id}")
def get_post(post_id: PostId, db: DB):
    return editing(find(db, post_id))


@admin.put("/{post_id}")
def update(post_id: PostId, data: Edit, db: DB):
    post = find(db, post_id, data.version)
    post.version += 1
    return save(db, post, data)


@admin.delete("/{post_id}")
def delete(post_id: PostId, db: DB, version: int = Query(ge=1)):
    post = find(db, post_id, version)
    db.delete(post)
    record(db, "news_delete", f"Новость № {post_id}")
    db.commit()
    return {"ok": True}


router.include_router(admin)
