from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./dev.db"
    secret_key: str = ""
    environment: str = "development"
    cors_origins: str = "http://localhost:5173"
    api_proxy_secret: str = ""
    session_idle_days: int = 7
    session_absolute_days: int = 30
    reauth_minutes: int = 5
    default_timezone: str = "Europe/Berlin"
    notes_encryption_key: str = ""
    backup_key: str = ""
    ai_provider: str = ""            # "anthropic" | "openai_compatible" | "" (disabled)
    ai_api_key: str = ""
    ai_model: str = ""               # required when a provider is set; no default because model names change
    ai_base_url: str = ""            # optional override (OpenAI-compatible servers, proxies, local models)
    ai_timeout_seconds: int = 30
    ai_max_tokens: int = 500   # companion replies are short; a lower cap bounds cost and keeps replies snappy
    ai_messages_per_hour: int = 30
    # gpt-6-luna defaults to spending reasoning tokens on every reply (~+1s each). "low" (or "none")
    # measured ~35% faster for companion chat with the same short-reply quality.
    ai_reasoning_effort: str = "low"
    vapid_private_key: str = ""      # Web Push (server-delivered notifications). Generate with: python -m app.tools.generate_vapid
    vapid_public_key: str = ""
    vapid_subject: str = ""          # e.g. mailto:you@example.com (required by push services)
    inprocess_reminder_worker: bool = False  # run the reminder dispatcher inside the web process (free-plan fallback)
    admin_email: str = ""            # Hassan's account email: the ONLY account allowed to manage personal notes

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    if len(s.secret_key) < 32:
        raise RuntimeError("SECRET_KEY must be set (min 32 chars). See .env.example.")
    if s.is_production and len(s.api_proxy_secret) < 32:
        raise RuntimeError("API_PROXY_SECRET must be set (min 32 chars) in production.")
    if s.is_production and not s.notes_encryption_key:
        raise RuntimeError("NOTES_ENCRYPTION_KEY is required when ENVIRONMENT=production.")
    if s.notes_encryption_key:
        from cryptography.fernet import Fernet
        try:
            Fernet(s.notes_encryption_key.encode())
        except Exception:
            raise RuntimeError("NOTES_ENCRYPTION_KEY is not a valid Fernet key. See .env.example.")
    return s
