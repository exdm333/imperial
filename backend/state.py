"""Private per-user course data. Updating a checklist must not overwrite progress."""

import json
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import ForeignKey, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Mapped, Session, mapped_column

from .auth import User, current_user
from .db import ROOT, Base, get_db

router = APIRouter()
SHARED = {"imperial-activity", "imperial-progress", "imperial-theme", "imperial-announcements"}
PAGE_KEYS = {
    "certificate": "imperial-certificate",
    "salary_calculator": "imperial-salary",
    "pickup_trainer": "imperial-trainer",
    "barcode_generator": "imperial-barcode",
}
KEYS = (
    SHARED
    | set(PAGE_KEYS.values())
    | {"imperial-checklist:" + path.stem for path in (ROOT / "pages").glob("*.html")}
)


class AccountValue(Base):
    __tablename__ = "account_values"
    user_id: Mapped[int] = mapped_column(ForeignKey(User.id), primary_key=True)
    key: Mapped[str] = mapped_column(primary_key=True)
    value: Mapped[str]


def read_state(db: Session, user: User, slug: str):
    # A lesson or a full-text search shouldn't download personal tool data.
    keys = SHARED | {"imperial-checklist:" + slug}
    if slug == "admin":
        keys = {"imperial-theme"}
    if slug in PAGE_KEYS:
        keys.add(PAGE_KEYS[slug])
    return dict(
        db.execute(
            select(AccountValue.key, AccountValue.value).where(
                AccountValue.user_id == user.id, AccountValue.key.in_(keys)
            )
        ).all()
    )


class Changes(BaseModel):
    account: int
    values: dict[str, str | None]


@router.put("/api/state")
def save_state(
    data: Changes,
    user: Annotated[User, Depends(current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    # A previous tab may outlive logout followed by login on a shared computer.
    if data.account != user.id:
        raise HTTPException(409, "Аккаунт изменился. Обновите страницу.")
    if not data.values.keys() <= KEYS or sum(len(v or "") for v in data.values.values()) > 65536:
        raise HTTPException(422, "Недопустимый формат сохранения.")
    for key, value in sorted(data.values.items()):
        if value is None:
            db.execute(
                AccountValue.__table__.delete().where(
                    AccountValue.user_id == user.id, AccountValue.key == key
                )
            )
            continue
        if key == "imperial-theme":
            valid = value in ("dark", "light")
        else:
            try:
                valid = isinstance(json.loads(value), (list, dict)) and "\x00" not in value
            except (ValueError, RecursionError):
                valid = False
        if not valid:
            raise HTTPException(422, "Неверные данные профиля.")
        db.execute(
            insert(AccountValue)
            .values(user_id=user.id, key=key, value=value)
            .on_conflict_do_update(index_elements=["user_id", "key"], set_={"value": value})
        )
    db.commit()
    return {"ok": True}
