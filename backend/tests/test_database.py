import os

import pytest
from pydantic import ValidationError
from sqlalchemy import URL, make_url

from app.core.config import Settings
from app.db.connection import check_database_connection

SAMPLE_ENV = {
    "DB_HOST": "db.internal",
    "DB_PORT": "5433",
    "DB_NAME": "dash",
    "DB_USER": "dash_user",
    "DB_PASSWORD": "p@ss:w/rd#1",  # special characters must survive URL building
}


def test_database_url_is_built_from_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for key, value in SAMPLE_ENV.items():
        monkeypatch.setenv(key, value)

    url = Settings(_env_file=None).database_url

    assert isinstance(url, URL)
    assert url.drivername == "postgresql+psycopg"
    assert url.host == "db.internal"
    assert url.port == 5433
    assert url.database == "dash"
    assert url.username == "dash_user"
    assert url.password == "p@ss:w/rd#1"


def test_special_characters_in_password_round_trip(monkeypatch: pytest.MonkeyPatch) -> None:
    for key, value in SAMPLE_ENV.items():
        monkeypatch.setenv(key, value)

    rendered = Settings(_env_file=None).database_url.render_as_string(hide_password=False)

    assert make_url(rendered).password == "p@ss:w/rd#1"


def test_password_is_required(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DB_PASSWORD", raising=False)

    with pytest.raises(ValidationError):
        Settings(_env_file=None)


@pytest.mark.skipif(
    os.getenv("RUN_DB_TESTS") != "1",
    reason="Set RUN_DB_TESTS=1 and configure DB_* to test against a live PostgreSQL database",
)
def test_live_database_connection() -> None:
    assert check_database_connection() is True
