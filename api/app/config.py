import os
from dataclasses import dataclass, field


def normalize_database_url(url: str) -> str:
    """Neon and Render hand out postgres:// or postgresql:// URLs; SQLAlchemy needs the psycopg 3 driver."""
    if url.startswith("postgres://"):
        url = "postgresql://" + url.removeprefix("postgres://")
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url.removeprefix("postgresql://")
    return url


@dataclass(frozen=True)
class Settings:
    database_url: str = "sqlite:///./gambitiq.db"
    allowed_origins: list[str] = field(default_factory=lambda: ["http://localhost:3000"])
    allowed_origin_regex: str | None = None
    user_agent: str = "gambitiq-api"

    @classmethod
    def from_env(cls) -> "Settings":
        origins = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000")
        return cls(
            database_url=normalize_database_url(os.getenv("DATABASE_URL", cls.database_url)),
            allowed_origins=[o.strip().rstrip("/") for o in origins.split(",") if o.strip()],
            allowed_origin_regex=os.getenv("ALLOWED_ORIGIN_REGEX") or None,
            user_agent=os.getenv("HTTP_USER_AGENT", cls.user_agent),
        )
