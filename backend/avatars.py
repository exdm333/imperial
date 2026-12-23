"""Authenticated profile photos. Only the normalized WebP is stored or served."""

import secrets
from io import BytesIO
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from PIL import Image, ImageOps
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert

from .auth import DB, Avatar, User, avatar_url, current_user, record

router = APIRouter(prefix="/api")
Member = Annotated[User, Depends(current_user)]
FORMATS = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}
MAX_BYTES = 5 * 1024 * 1024
MAX_PIXELS = 16_000_000
SIZE = (384, 384)


def check_owner(account: int, user: Member) -> int:
    # A tab can outlive a logout and the next user's login on this computer.
    if account != user.id:
        raise HTTPException(409, "Аккаунт изменился. Обновите страницу.")
    return user.id


Owner = Annotated[int, Depends(check_owner)]


async def read_upload(request: Request) -> tuple[BytesIO, str]:
    mime = request.headers.get("content-type", "").partition(";")[0].strip().lower()
    if mime not in FORMATS:
        raise HTTPException(415, "Выберите фотографию в формате JPEG, PNG или WebP.")
    # Content-Length may be missing, e.g. for chunked uploads.
    stream = BytesIO()
    async for chunk in request.stream():
        if stream.tell() + len(chunk) > MAX_BYTES:
            raise HTTPException(413, "Размер файла не должен превышать 5 МБ.")
        stream.write(chunk)
    return stream, FORMATS[mime]


def normalize_photo(stream: BytesIO, file_format: str) -> bytes:
    try:
        # Restrict the decoder to the declared format. Never accept arbitrary uploads.
        with Image.open(stream, formats=[file_format]) as image:
            if image.width * image.height > MAX_PIXELS:
                raise HTTPException(413, "Разрешение фотографии не должно превышать 16 Мп.")
            if getattr(image, "is_animated", False):
                raise HTTPException(422, "Выберите изображение без анимации.")
            image.draft("RGB", SIZE)
            ImageOps.exif_transpose(image, in_place=True)
            # PNG transparency can live in a palette or a color key instead of an alpha channel.
            if image.mode not in ("RGB", "RGBA") or "transparency" in image.info:
                image = image.convert("RGBA")
            photo = ImageOps.fit(image, SIZE, method=Image.Resampling.LANCZOS)
    except Image.DecompressionBombError:
        raise HTTPException(413, "Разрешение фотографии не должно превышать 16 Мп.") from None
    except (OSError, EOFError, ValueError, SyntaxError):
        raise HTTPException(422, "Не удалось прочитать фотографию. Выберите другой файл.") from None
    photo.info.clear()
    result = BytesIO()
    photo.save(result, "WEBP", quality=88)
    return result.getvalue()


@router.post("/me/avatar")
def upload_avatar(
    user_id: Owner, upload: Annotated[tuple[BytesIO, str], Depends(read_upload)], db: DB
):
    image = normalize_photo(*upload)
    version = secrets.token_hex(12)
    stmt = insert(Avatar).values(user_id=user_id, version=version, image=image)
    db.execute(
        stmt.on_conflict_do_update(
            index_elements=[Avatar.user_id],
            set_={"version": stmt.excluded.version, "image": stmt.excluded.image},
        )
    )
    record(db, "avatar_upload", path="/profile")
    db.commit()
    return {"avatar_url": avatar_url(user_id, version)}


@router.delete("/me/avatar")
def delete_avatar(user_id: Owner, db: DB):
    removed = db.execute(delete(Avatar).where(Avatar.user_id == user_id))
    if removed.rowcount:
        record(db, "avatar_delete", path="/profile")
    db.commit()
    return {"avatar_url": None}


@router.get("/avatars/{user_id}")
def get_avatar(user_id: int, user: Member, db: DB):
    if user_id != user.id and not user.is_admin:
        raise HTTPException(403, "Недостаточно прав для просмотра фотографии.")
    image = db.scalar(select(Avatar.image).where(Avatar.user_id == user_id))
    if image is None:
        raise HTTPException(404, "Фотография не найдена.")
    return Response(content=image, media_type="image/webp")
