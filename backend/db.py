from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from redis import Redis
from sqlalchemy import URL, create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

ROOT = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ROOT / ".env", extra="ignore", hide_input_in_errors=True
    )

    admin_login: str = Field(min_length=1, max_length=64, pattern=r"^\S+$")
    admin_password: SecretStr = Field(min_length=12, max_length=256)
    session_hours: int = Field(default=12, ge=1, le=720)
    cookie_secure: bool = True
    postgres_host: str = "127.0.0.1"
    postgres_port: int = 5432
    postgres_user: str = "imperial"
    postgres_password: SecretStr = Field(min_length=1)
    postgres_db: str = "imperial"
    redis_url: SecretStr = SecretStr("redis://127.0.0.1:6379/0")


class Base(DeclarativeBase):
    pass


settings = Settings()
engine = create_engine(
    URL.create(
        "postgresql+psycopg",
        username=settings.postgres_user,
        password=settings.postgres_password.get_secret_value(),
        host=settings.postgres_host,
        port=settings.postgres_port,
        database=settings.postgres_db,
    ),
    pool_pre_ping=True,
    hide_parameters=True,
)
SessionLocal = sessionmaker(engine, expire_on_commit=False)
cache = Redis.from_url(
    settings.redis_url.get_secret_value(),
    decode_responses=True,
    socket_connect_timeout=2,
    socket_timeout=2,
)


def get_db():
    with SessionLocal() as db:
        yield db
