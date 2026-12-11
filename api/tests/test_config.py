from app.config import Settings, normalize_database_url


def test_database_urls_get_the_psycopg_driver():
    assert normalize_database_url("postgres://u:p@host/db") == "postgresql+psycopg://u:p@host/db"
    assert (
        normalize_database_url("postgresql://u:p@ep-x.neon.tech/db?sslmode=require")
        == "postgresql+psycopg://u:p@ep-x.neon.tech/db?sslmode=require"
    )
    assert normalize_database_url("sqlite:///./local.db") == "sqlite:///./local.db"


def test_settings_from_env(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgres://u:p@h/d")
    monkeypatch.setenv("ALLOWED_ORIGINS", "https://gambitiq.vercel.app/, http://localhost:3000")
    settings = Settings.from_env()
    assert settings.database_url == "postgresql+psycopg://u:p@h/d"
    assert settings.allowed_origins == ["https://gambitiq.vercel.app", "http://localhost:3000"]
