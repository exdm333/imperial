"""News feed for signed-in staff. Drafts are available only in the admin API."""

from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import DateTime, Index, select
from sqlalchemy.orm import Mapped, mapped_column

from .auth import DB, current_user, now, record, require_admin
from .db import Base

PostId = Annotated[int, Path(ge=1, le=2**31 - 1)]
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


@router.get("/news", dependencies=[Depends(current_user)])
def feed(db: DB, offset: int = Query(0, ge=0, le=2**31 - 1)):
    size = 12
    posts = db.scalars(
        select(Post)
        .where(Post.published_at.is_not(None))
        .order_by(Post.pinned.desc(), Post.published_at.desc(), Post.id.desc())
        .offset(offset)
        .limit(size + 1)
    ).all()
    return {"items": [article(p) for p in posts[:size]], "has_more": len(posts) > size}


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
