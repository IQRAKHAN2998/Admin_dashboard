"""Prepare the dedicated Playwright E2E database (admin_dashboard_e2e).

DESTRUCTIVE in normal mode. Normal mode drops and recreates the database named exactly
admin_dashboard_e2e, runs migrations, and loads demo data. No other database is changed.

Protections:
- The only database this script may change is the exact name TARGET_DB. There is no suffix
  match, no regex, and no environment override.
- The development database (admin_dashboard) is never connected to or changed.
- The real backend .env is read on every run with python-dotenv, independently of environment
  variables. If its DB_NAME equals TARGET_DB, the script refuses.
- --env-file is accepted only with --check. It is checked in addition to the real .env, never instead of it.
- Passwords, tokens and connection URLs are never printed.

Usage (run from the backend folder):
  python -m scripts.prepare_e2e_database --check
  set SEED_ADMIN_PASSWORD=<8+ characters>
  python -m scripts.prepare_e2e_database
"""

from __future__ import annotations

import argparse
import os
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import psycopg
from dotenv import dotenv_values
from psycopg import sql

TARGET_DB = "admin_dashboard_e2e"
MAINTENANCE_DB = "postgres"
PROTECTED_DB = "admin_dashboard"
PASSWORD_ENV_VAR = "SEED_ADMIN_PASSWORD"
MIN_PASSWORD_LENGTH = 8

BACKEND_DIR = Path(__file__).resolve().parents[1]
REAL_ENV_FILE = BACKEND_DIR.parent / ".env"  # the same file app/core/config.py reads

RECOVERY_CREATE_COMMAND = 'psql -U postgres -d postgres -c "CREATE DATABASE admin_dashboard_e2e;"'
RECOVERY_RESTORE_COMMAND = (
    'psql -U postgres -d postgres -c "ALTER DATABASE admin_dashboard_e2e WITH ALLOW_CONNECTIONS true;"'
)

EXIT_OK = 0
EXIT_REFUSED = 1  # validation failed, nothing was changed
EXIT_FAILED = 2  # a safety check stopped the run, or an error occurred; see the printed state

DATABASE_EXISTS_SQL = "SELECT 1 FROM pg_database WHERE datname = %s"
SESSIONS_SQL = "SELECT count(*) FROM pg_stat_activity WHERE datname = %s AND pid <> pg_backend_pid()"
PERMISSIONS_EXISTING_SQL = """
SELECT
  pg_has_role(current_user, pg_get_userbyid(datdba), 'USAGE') AS has_owner_privileges,
  (SELECT rolsuper OR rolcreatedb FROM pg_roles WHERE rolname = current_user) AS can_create_database
FROM pg_database
WHERE datname = %s
"""
PERMISSIONS_CREATE_SQL = "SELECT rolsuper OR rolcreatedb FROM pg_roles WHERE rolname = current_user"


class Refused(Exception):
    """Validation failed before anything was changed. Exit code 1."""


class Stopped(Exception):
    """A safety check failed during the run. Exit code 2, and recovery runs if state was changed."""


@dataclass
class OperationState:
    """What has changed so far, so error recovery acts only on real changes."""

    db_existed_at_start: bool = False
    db_exists: bool = False
    connections_disabled: bool = False
    drop_completed: bool = False
    create_completed: bool = False


# ---------------------------------------------------------------- validation (no connections)


def _read_db_name(env_file: Path) -> str:
    if not env_file.is_file():
        raise Refused(f"env file {env_file.name} was not found.")
    name = (dotenv_values(env_file).get("DB_NAME") or "").strip()
    if not name:
        raise Refused(f"DB_NAME is missing from {env_file.name}.")
    return name


def _refuse_if_target(name: str, source: str) -> None:
    if name.lower() == TARGET_DB:
        raise Refused(
            f"DB_NAME in {source} is {TARGET_DB}. The E2E target must differ from the development database."
        )


def validate_inputs(database: str, env_file: str | None, check: bool) -> None:
    if database != TARGET_DB:
        raise Refused(f"only {TARGET_DB} may be prepared. Got {database!r}.")
    if env_file and not check:
        raise Refused("--env-file is allowed only with --check.")
    _refuse_if_target(_read_db_name(REAL_ENV_FILE), "the real backend .env")
    if env_file:
        _refuse_if_target(_read_db_name(Path(env_file)), "the --env-file")


def require_password() -> None:
    value = os.environ.get(PASSWORD_ENV_VAR, "")
    if len(value) < MIN_PASSWORD_LENGTH:
        raise Refused(
            f"{PASSWORD_ENV_VAR} must be set to at least {MIN_PASSWORD_LENGTH} characters "
            "in this shell. Its value is never shown."
        )


# ---------------------------------------------------------------- database helpers


def _connect(dbname: str) -> psycopg.Connection[Any]:
    """Open an autocommit connection to dbname using the backend's connection settings."""
    from psycopg.conninfo import make_conninfo

    from app.core.config import get_settings

    settings = get_settings()
    conninfo = make_conninfo(
        host=settings.db_host,
        port=str(settings.db_port),
        user=settings.db_user,
        password=settings.db_password.get_secret_value(),
        dbname=dbname,
    )
    return psycopg.connect(conninfo, autocommit=True)


def _current_database(conn: psycopg.Connection[Any]) -> str:
    return str(conn.execute("SELECT current_database()").fetchone()[0])


def _assert_maintenance(conn: psycopg.Connection[Any]) -> None:
    actual = _current_database(conn)
    if actual != MAINTENANCE_DB:
        raise Stopped(f"maintenance connection reports {actual!r}, expected {MAINTENANCE_DB!r}.")


def _verify_database(dbname: str, connect: Callable[[str], Any]) -> None:
    """Connect to dbname, confirm current_database(), and close the connection before returning."""
    with connect(dbname) as conn:
        actual = _current_database(conn)
    if actual != dbname:
        raise Stopped(f"connected to {actual!r}, expected {dbname!r}.")


def _database_exists(conn: psycopg.Connection[Any]) -> bool:
    return conn.execute(DATABASE_EXISTS_SQL, (TARGET_DB,)).fetchone() is not None


def _check_permissions(conn: psycopg.Connection[Any], exists: bool) -> None:
    if exists:
        row = conn.execute(PERMISSIONS_EXISTING_SQL, (TARGET_DB,)).fetchone()
        if row is None or not (row[0] and row[1]):
            raise Stopped(
                "the database role lacks the owner privileges or CREATEDB needed to drop and recreate "
                "the E2E database. Nothing was changed."
            )
    else:
        row = conn.execute(PERMISSIONS_CREATE_SQL).fetchone()
        if row is None or not row[0]:
            raise Stopped("the database role lacks CREATEDB. Nothing was changed.")


def _external_session_count(conn: psycopg.Connection[Any]) -> int:
    row = conn.execute(SESSIONS_SQL, (TARGET_DB,)).fetchone()
    return int(row[0])


def _set_connections(conn: psycopg.Connection[Any], allow: bool) -> None:
    flag = sql.SQL("true" if allow else "false")
    conn.execute(sql.SQL("ALTER DATABASE {} WITH ALLOW_CONNECTIONS {}").format(sql.Identifier(TARGET_DB), flag))


def _drop_target(conn: psycopg.Connection[Any]) -> None:
    conn.execute(sql.SQL("DROP DATABASE {}").format(sql.Identifier(TARGET_DB)))


def _create_target(conn: psycopg.Connection[Any]) -> None:
    conn.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(TARGET_DB)))


# ---------------------------------------------------------------- app settings, migrations, seed


def _assert_settings_target() -> None:
    from app.core.config import get_settings

    if get_settings().db_name != TARGET_DB:
        raise Stopped("application settings do not point at the E2E database. Nothing was migrated or seeded.")


def _migrate() -> None:
    from alembic import command
    from alembic.config import Config

    _assert_settings_target()
    config = Config()
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    command.upgrade(config, "head")


def _seed() -> dict[str, int]:
    from app.db.session import get_engine, session_scope
    from scripts import seed_demo

    _assert_settings_target()
    if get_engine().url.database != TARGET_DB:
        raise Stopped("the application engine does not point at the E2E database. Nothing was seeded.")
    password = os.environ[PASSWORD_ENV_VAR]
    with session_scope() as db:
        return seed_demo._seed(db, password)


# ---------------------------------------------------------------- modes


def _run_check(connect: Callable[[str], Any]) -> None:
    """Read-only. Changes nothing."""
    with connect(MAINTENANCE_DB) as maintenance:
        _assert_maintenance(maintenance)
        exists = _database_exists(maintenance)
        _check_permissions(maintenance, exists)
        if exists:
            _verify_database(TARGET_DB, connect)
            print(f"OK: {TARGET_DB} exists and current_database() was verified.")
            print(f"Other sessions connected to it now: {_external_session_count(maintenance)}.")
            print("Normal mode would disable connections, drop and recreate it, migrate, and seed.")
        else:
            print(f"OK: {TARGET_DB} does not exist. Normal mode would create it, migrate, and seed.")
    print("Check mode made no changes.")


def _run_prepare(
    connect: Callable[[str], Any],
    state: OperationState,
    migrate: Callable[[], None],
    seed: Callable[[], dict[str, int]],
) -> dict[str, int]:
    with connect(MAINTENANCE_DB) as maintenance:
        _assert_maintenance(maintenance)
        exists = _database_exists(maintenance)
        state.db_existed_at_start = exists
        state.db_exists = exists
        _check_permissions(maintenance, exists)

        if exists:
            _verify_database(TARGET_DB, connect)  # target connection is closed before any session check
            if _external_session_count(maintenance) > 0:
                raise Stopped(f"{TARGET_DB} has active sessions. Nothing was changed.")
            _set_connections(maintenance, allow=False)
            state.connections_disabled = True
            if _external_session_count(maintenance) > 0:
                raise Stopped(
                    "sessions appeared after connections were disabled. Connections will be restored "
                    "and nothing was dropped."
                )
            _drop_target(maintenance)
            state.drop_completed = True
            state.connections_disabled = False  # the old database no longer exists
            state.db_exists = False
        elif _database_exists(maintenance):
            # Recheck immediately before creating. If another process created it, leave it alone.
            raise Stopped(f"{TARGET_DB} appeared before creation. Nothing was changed.")

        _create_target(maintenance)
        state.create_completed = True  # a new database has connections enabled by default
        state.db_exists = True

    _verify_database(TARGET_DB, connect)
    migrate()
    _verify_database(TARGET_DB, connect)
    return seed()


def _recover(state: OperationState, connect: Callable[[str], Any]) -> None:
    if state.connections_disabled and not state.drop_completed:
        try:
            with connect(MAINTENANCE_DB) as maintenance:
                if _database_exists(maintenance):
                    _set_connections(maintenance, allow=True)
                    state.connections_disabled = False
                    print(f"Restored connections to {TARGET_DB}.")
                else:
                    state.connections_disabled = False
                    print(f"{TARGET_DB} is not present. No connection setting to restore.")
        except Exception as exc:
            print(f"Could not restore connections automatically ({type(exc).__name__}).")
            print(f"Run this command to restore them: {RECOVERY_RESTORE_COMMAND}")
    if state.drop_completed and not state.create_completed:
        print(f"{TARGET_DB} no longer exists. The original admin_dashboard was not touched.")
        print(f"Recreate only the E2E database with: {RECOVERY_CREATE_COMMAND}")
        print("Then run: python -m scripts.prepare_e2e_database")


# ---------------------------------------------------------------- entry point


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Prepare the dedicated E2E database.")
    parser.add_argument("--check", action="store_true", help="read-only checks; changes nothing")
    parser.add_argument("--database", default=TARGET_DB, help=f"must be exactly {TARGET_DB}")
    parser.add_argument("--env-file", default=None, help="extra env file to check; allowed only with --check")
    args = parser.parse_args(argv)

    try:
        validate_inputs(args.database, args.env_file, args.check)
        if not args.check:
            require_password()
    except Refused as exc:
        print(f"Refusing: {exc}")
        return EXIT_REFUSED

    # Fixed value, never read from the environment. Set before any app module reads settings.
    os.environ["DB_NAME"] = TARGET_DB
    from app.core.config import get_settings

    get_settings.cache_clear()

    if args.check:
        try:
            _run_check(_connect)
            return EXIT_OK
        except Stopped as exc:
            print(f"Stopped: {exc}")
            return EXIT_FAILED
        except Exception as exc:
            print(f"Failed ({type(exc).__name__}). Nothing else was run.")
            return EXIT_FAILED

    state = OperationState()
    try:
        created = _run_prepare(_connect, state, _migrate, _seed)
    except Stopped as exc:
        print(f"Stopped: {exc}")
        _recover(state, _connect)
        return EXIT_FAILED
    except Exception as exc:
        print(f"Failed ({type(exc).__name__}). Recovery was attempted; see the messages above.")
        _recover(state, _connect)
        return EXIT_FAILED

    print(f"E2E database ready: {TARGET_DB}")
    for table, count in created.items():
        print(f"  {table}: {count} created this run")
    return EXIT_OK


if __name__ == "__main__":
    raise SystemExit(main())
