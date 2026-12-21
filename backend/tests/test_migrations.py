"""Migration tests.

Always run (no database needed):
  - the migration history has a single head
  - the initial migration renders as offline SQL
  - updated_at is declared only on the approved models

Run only when RUN_DB_TESTS=1 (needs the PostgreSQL test database from docker compose):
  RUN_DB_TESTS=1 pytest tests/test_migrations.py

The live tests use the database named by TEST_DB_NAME (default admin_dashboard_test),
never DB_NAME. They drop and recreate the public schema of that database, so the
name must end in _test or the tests refuse to run.
"""
import os
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import NullPool

import app.models  # noqa: F401  (registers every table on Base.metadata)
from app.core.config import ENV_FILE, get_settings
from app.db.base import Base
from app.models import User

BACKEND_DIR = Path(__file__).resolve().parents[1]
INITIAL_REVISION = "6f2d9c1b8a40"
HEAD_REVISION = "d8b3f1a6c502"  # Step 15: app_settings id primary key (after admin token version and app settings)
EXPECTED_TABLES = {
    "admins",
    "users",
    "products",
    "orders",
    "order_items",
    "transactions",
    "notifications",
    "app_settings",
}
# Only these models carry updated_at (see app/models/*.py and the roadmap).
UPDATED_AT_TABLES = {"admins", "users", "products", "orders"}


def _alembic_config() -> Config:
    # Built without the ini file, so alembic/env.py does not reconfigure logging.
    config = Config()
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    return config


class _TestDatabaseSettings(BaseSettings):
    """Reads TEST_DB_NAME from the environment or .env. Kept in this file so app/core/config.py is unchanged."""

    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")

    test_db_name: str = "admin_dashboard_test"


@pytest.fixture
def live_database(monkeypatch: pytest.MonkeyPatch) -> Iterator[Engine]:
    """Point the app at the test database and give the test an empty public schema."""
    if os.getenv("RUN_DB_TESTS") != "1":
        pytest.skip("Set RUN_DB_TESTS=1 to run migration tests against the PostgreSQL test database")

    test_db_name = _TestDatabaseSettings().test_db_name
    if not test_db_name.endswith("_test"):
        pytest.fail("TEST_DB_NAME must end in '_test'. Refusing to drop schemas in this database.")

    # DB_NAME set in the environment overrides .env, so alembic/env.py and
    # get_settings() both target the test database for this test only.
    monkeypatch.setenv("DB_NAME", test_db_name)
    get_settings.cache_clear()

    engine = create_engine(get_settings().database_url, poolclass=NullPool)
    with engine.begin() as connection:
        connection.execute(text("DROP SCHEMA IF EXISTS public CASCADE"))
        connection.execute(text("CREATE SCHEMA public"))
    yield engine
    engine.dispose()
    get_settings.cache_clear()


def _upgrade_head() -> None:
    command.upgrade(_alembic_config(), "head")


def _table_names(engine: Engine) -> set[str]:
    return set(inspect(engine).get_table_names()) - {"alembic_version"}


# --- Always run ---------------------------------------------------------------


def test_migration_history_has_single_head() -> None:
    script = ScriptDirectory.from_config(_alembic_config())
    assert script.get_heads() == [HEAD_REVISION]


def test_initial_migration_renders_offline_sql(capsys: pytest.CaptureFixture[str]) -> None:
    command.upgrade(_alembic_config(), "head", sql=True)
    sql = capsys.readouterr().out

    for table in EXPECTED_TABLES:
        assert f"CREATE TABLE {table} (" in sql, table
    assert "ck_admins_role_valid" in sql
    assert "ix_orders_status_created_at" in sql


def test_updated_at_declared_only_on_approved_models() -> None:
    declared = {table.name for table in Base.metadata.sorted_tables if "updated_at" in table.c}
    assert declared == UPDATED_AT_TABLES


def test_updated_at_uses_server_default_and_orm_onupdate() -> None:
    for name in UPDATED_AT_TABLES:
        column = Base.metadata.tables[name].c.updated_at
        assert column.server_default is not None, name
        assert column.onupdate is not None, name
        assert column.nullable is False, name


# --- Live PostgreSQL (RUN_DB_TESTS=1) -----------------------------------------


def test_upgrade_head_matches_models(live_database: Engine) -> None:
    _upgrade_head()

    with live_database.connect() as connection:
        context = MigrationContext.configure(connection, opts={"compare_type": True})
        differences = compare_metadata(context, Base.metadata)

    assert differences == []


def test_upgrade_creates_all_tables_and_updated_at_only_where_approved(live_database: Engine) -> None:
    _upgrade_head()

    inspector = inspect(live_database)
    tables = _table_names(live_database)
    assert tables == EXPECTED_TABLES

    with_updated_at = {
        table
        for table in tables
        if "updated_at" in {column["name"] for column in inspector.get_columns(table)}
    }
    assert with_updated_at == UPDATED_AT_TABLES


def test_downgrade_to_base_then_upgrade_again(live_database: Engine) -> None:
    _upgrade_head()

    command.downgrade(_alembic_config(), "base")
    assert _table_names(live_database) == set()

    _upgrade_head()
    assert _table_names(live_database) == EXPECTED_TABLES


def test_orm_update_refreshes_updated_at(live_database: Engine) -> None:
    _upgrade_head()
    session_factory = sessionmaker(bind=live_database, expire_on_commit=False)

    with session_factory() as session:
        user = User(name="Timestamp Test", email="timestamp@example.com")
        session.add(user)
        session.commit()
        user_id = user.id
        session.refresh(user)
        first_updated_at = user.updated_at

    with session_factory() as session:
        user = session.get(User, user_id)
        user.name = "Timestamp Test Renamed"
        session.commit()
        session.refresh(user)
        second_updated_at = user.updated_at

    assert second_updated_at > first_updated_at
