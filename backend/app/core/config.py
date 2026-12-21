from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL

# Project root is three levels up from this file: core -> app -> backend -> root
ENV_FILE = Path(__file__).resolve().parents[3] / ".env"

MIN_JWT_SECRET_LENGTH = 32


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")

    app_name: str = "Admin Dashboard API"
    environment: str = "development"
    cors_origins: list[str] = ["http://localhost:5173"]

    # PostgreSQL connection. DB_PASSWORD has no default on purpose: the app
    # refuses to start without it instead of falling back to a known secret.
    db_host: str = "localhost"
    db_port: int = 5432
    db_name: str = "admin_dashboard"
    db_user: str = "postgres"
    db_password: SecretStr
    db_echo: bool = False
    db_pool_size: int = 5
    db_max_overflow: int = 10

    # Authentication. The secret has no default for the same reason as DB_PASSWORD.
    jwt_secret_key: SecretStr
    access_token_expire_minutes: int = Field(default=60, gt=0)

    @field_validator("jwt_secret_key")
    @classmethod
    def _check_jwt_secret_length(cls, value: SecretStr) -> SecretStr:
        if len(value.get_secret_value()) < MIN_JWT_SECRET_LENGTH:
            raise ValueError(f"JWT_SECRET_KEY must be at least {MIN_JWT_SECRET_LENGTH} characters")
        return value

    @property
    def database_url(self) -> URL:
        """Build the connection URL. URL.create escapes special characters in the password."""
        return URL.create(
            drivername="postgresql+psycopg",
            username=self.db_user,
            password=self.db_password.get_secret_value(),
            host=self.db_host,
            port=self.db_port,
            database=self.db_name,
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
