"""Typed application settings, read from environment variables or api/.env."""

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

API_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=API_ROOT / ".env", extra="ignore")

    environment: str = "development"
    database_url: str = f"sqlite:///{(API_ROOT / 'xpns.db').as_posix()}"

    # Sessions
    jwt_secret: str = Field(default="dev-only-change-me-dev-only-change-me", min_length=32)
    session_hours: int = 12
    cookie_secure: bool = False

    # Files
    storage_dir: Path = API_ROOT / "storage"
    template_path: Path = API_ROOT / "templates" / "reimbursement-template.xlsx"
    max_upload_mb: int = 10

    # Who may sign in: comma-separated email domains; empty means any domain.
    allowed_email_domains: str = ""

    # Cloud AI (Gemini free tier). Off until the founder approves its data terms.
    gemini_enabled: bool = False
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    gemini_daily_limit: int = 200

    # Exchange rates (ECB reference rates via Frankfurter; only currency + date are sent)
    fx_api_url: str = "https://api.frankfurter.dev/v1"

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def email_domains(self) -> list[str]:
        return [d.strip().lower() for d in self.allowed_email_domains.split(",") if d.strip()]


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if settings.is_production and settings.jwt_secret.startswith("dev-only"):
        raise RuntimeError("Set JWT_SECRET before running in production.")
    return settings
