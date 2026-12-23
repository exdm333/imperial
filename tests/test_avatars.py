"""Profile photos on a private PostgreSQL schema shared with the auth test fixture."""

import secrets
from io import BytesIO

from PIL import Image

from backend import avatars

pytest_plugins = ("tests.test_auth",)


def photo(fmt="PNG", size=(72, 72), **options):
    output = BytesIO()
    Image.new("RGB", size, "gold").save(output, fmt, **options)
    return output.getvalue()


def test_avatar_lifecycle_and_permissions(accounts):
    admin, staff, _, _ = accounts
    credentials = {"login": "student", "password": secrets.token_urlsafe(16)}
    created = admin.post("/api/admin/users", json=credentials).json()
    account = created["id"]
    path = f"/api/me/avatar?account={account}"
    assert created["avatar_url"] is None
    assert staff.get("/api/me/profile").status_code == 401
    assert staff.post(path, content=b"").status_code == 401
    assert staff.delete(path).status_code == 401
    assert staff.post("/api/login", json=credentials).is_success
    assert admin.get(f"/api/avatars/{account}").status_code == 404

    image = photo()
    posted = staff.post(path, content=image, headers={"content-type": "image/png"})
    assert posted.is_success
    url = posted.json()["avatar_url"]
    assert url.startswith(f"/api/avatars/{account}?v=")
    assert staff.get("/api/me").json()["avatar_url"] == url
    assert staff.get("/api/me/profile").json()["avatar_url"] == url
    saved = staff.get(url)
    assert saved.is_success and saved.headers["content-type"] == "image/webp"
    assert admin.get(url).content == saved.content
    assert admin.get("/api/admin/users").json()[1]["avatar_url"] == url
    assert admin.get("/api/admin/sessions").json()["items"][0]["avatar_url"] == url

    # A stale tab must never overwrite the new account's photograph.
    assert admin.post(path, content=image, headers={"content-type": "image/png"}).status_code == 409
    assert admin.delete(path).status_code == 409
    admin_id = admin.get("/api/me").json()["id"]
    admin_photo = admin.post(
        f"/api/me/avatar?account={admin_id}",
        content=photo("WEBP"),
        headers={"content-type": "image/webp"},
    )
    assert admin_photo.is_success
    assert staff.get(admin_photo.json()["avatar_url"]).status_code == 403
    replacement = staff.post(path, content=photo("JPEG"), headers={"content-type": "image/jpeg"})
    assert replacement.is_success and replacement.json()["avatar_url"] != url
    assert staff.delete(path).json() == {"avatar_url": None}
    assert staff.get(url).status_code == 404
    assert staff.get("/api/me").json()["avatar_url"] is None
    assert staff.post("/api/logout").is_success
    assert staff.get(url).status_code == 401
    events = admin.get("/api/admin/logs", params={"user_id": account, "category": "profile"}).json()
    assert [row["action"] for row in events["items"]] == [
        "avatar_delete",
        "avatar_upload",
        "avatar_upload",
    ]


def test_photo_orientation_cropping_and_metadata():
    source = Image.new("RGB", (160, 80), "green")
    source.paste("red", (40, 0, 80, 80))
    source.paste("blue", (80, 0, 120, 80))
    metadata = Image.Exif()
    metadata[274] = 6  # Rotate 90 degrees clockwise.
    metadata[270] = "private EXIF"
    raw = BytesIO()
    source.save(raw, "JPEG", exif=metadata)
    data = avatars.normalize_photo(raw, "JPEG")
    with Image.open(BytesIO(data)) as result:
        assert result.format == "WEBP" and result.size == (384, 384)
        assert not result.getexif() and b"private EXIF" not in data
        assert result.getpixel((192, 32))[0] > 220
        assert result.getpixel((192, 352))[2] > 220


def test_png_transparency():
    raw = photo(transparency=(255, 215, 0))
    data = avatars.normalize_photo(BytesIO(raw), "PNG")
    with Image.open(BytesIO(data)) as result:
        assert result.getpixel((0, 0))[3] == 0


def test_invalid_uploads_keep_previous_avatar(accounts):
    admin, _, _, _ = accounts
    account = admin.get("/api/me").json()["id"]
    path = f"/api/me/avatar?account={account}"
    image = photo()
    url = admin.post(path, headers={"content-type": "image/png"}, content=image).json()[
        "avatar_url"
    ]
    animated = photo("WEBP", save_all=True, append_images=[Image.new("RGB", (72, 72), "red")])
    for mime, data, status in [
        ("image/svg+xml", b"<svg></svg>", 415),
        ("image/png", b"", 422),
        ("image/png", b"broken", 422),
        ("image/png", image[:50], 422),
        ("image/jpeg", image, 422),
        ("image/webp", animated, 422),
        ("image/png", b"x" * (avatars.MAX_BYTES + 1), 413),
        ("image/png", photo("PNG", (4001, 4000)), 413),
    ]:
        response = admin.post(path, headers={"content-type": mime}, content=data)
        assert response.status_code == status and response.json()["detail"], (mime, len(data))
    assert admin.get("/api/me").json()["avatar_url"] == url


def test_profile_shows_dates_without_session_counts(accounts):
    admin, staff, _, _ = accounts
    credentials = {"login": "employee", "password": secrets.token_urlsafe(16)}
    created = admin.post("/api/admin/users", json=credentials).json()
    assert staff.post("/api/login", json=credentials).is_success
    assert staff.post("/api/activity", json={"path": "/profile"}).is_success
    assert staff.post("/api/login", json=credentials).is_success
    data = staff.get("/api/me/profile").json()
    assert data["id"] == created["id"] and data["created_at"] == created["created_at"]
    assert "session_count" not in data and "active_sessions" not in data
    assert data["last_login"] == admin.get("/api/admin/sessions").json()["items"][0]["login_at"]
    assert "password_hash" not in data and "token_digest" not in data
