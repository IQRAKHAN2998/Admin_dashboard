"""Unit tests for scripts/prepare_e2e_database.py.

These tests never connect to PostgreSQL. Every database helper is replaced with a fake that records
the calls, so the safety sequence and the refusal rules can be checked without touching any database.
"""

from pathlib import Path

import pytest
from psycopg import sql

from scripts import prepare_e2e_database as prep

TARGET = "admin_dashboard_e2e"
DB_PASSWORD_VALUE = "super-secret-db-pass-123"
SEED_PASSWORD_VALUE = "Test-pass-1234"


class FakeServer:
    """Stands in for PostgreSQL. Records each operation in order."""

    def __init__(self, exists: bool, sessions: int = 0) -> None:
        self.exists = exists
        self.sessions = sessions
        self.sessions_after_disable: int | None = None
        self.connections_allowed = True
        self.perms_ok = True
        self.race_on_recheck = False
        self.exists_checks = 0
        self.fail_on: set[str] = set()
        self.calls: list = []


class FakeContext:
    def __enter__(self):
        return None

    def __exit__(self, *exc_info) -> bool:
        return False


class FakeConnection:
    """Records every statement passed to execute()."""

    def __init__(self) -> None:
        self.statements: list = []

    def execute(self, statement, params=None):
        self.statements.append(statement)
        return None


@pytest.fixture
def env_files(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """A real-looking backend .env (pointing at the dev DB) plus a fixed seed password, both in tmp."""
    real_env = tmp_path / ".env"
    real_env.write_text(
        f"DB_NAME=admin_dashboard\nDB_PASSWORD={DB_PASSWORD_VALUE}\nJWT_SECRET_KEY=x\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(prep, "REAL_ENV_FILE", real_env)
    monkeypatch.setenv("SEED_ADMIN_PASSWORD", SEED_PASSWORD_VALUE)
    monkeypatch.setenv("DB_NAME", "admin_dashboard")  # so monkeypatch restores it after each test
    return tmp_path


@pytest.fixture
def server(monkeypatch: pytest.MonkeyPatch, env_files) -> FakeServer:
    return _install(monkeypatch, FakeServer(exists=True))


def _install(monkeypatch: pytest.MonkeyPatch, srv: FakeServer) -> FakeServer:
    def connect(dbname: str):
        return FakeContext()

    def database_exists(conn):
        srv.calls.append("exists")
        srv.exists_checks += 1
        if srv.race_on_recheck and srv.exists_checks >= 2:
            return True
        return srv.exists

    def external_sessions(conn):
        srv.calls.append("sessions")
        if not srv.connections_allowed and srv.sessions_after_disable is not None:
            return srv.sessions_after_disable
        return srv.sessions

    def set_connections(conn, allow: bool):
        srv.calls.append(("alter", allow))
        if allow and "restore" in srv.fail_on:
            raise RuntimeError("simulated restore failure")
        if not allow and "alter_false" in srv.fail_on:
            raise RuntimeError("simulated alter failure")
        srv.connections_allowed = allow

    def drop_target(conn):
        srv.calls.append("drop")
        if "drop" in srv.fail_on:
            raise RuntimeError("simulated drop failure")
        srv.exists = False

    def create_target(conn):
        srv.calls.append("create")
        if "create" in srv.fail_on:
            raise RuntimeError("simulated create failure")
        srv.exists = True

    def check_permissions(conn, exists: bool):
        srv.calls.append("perms")
        if not srv.perms_ok:
            raise prep.Stopped("insufficient privileges (simulated).")

    def verify_database(name: str, connect):
        srv.calls.append(("verify", name))

    def noop(*args, **kwargs):
        return None

    def migrate():
        srv.calls.append("migrate")

    def seed():
        srv.calls.append("seed")
        return {"admins": 3, "users": 5, "products": 6, "orders": 3}

    monkeypatch.setattr(prep, "_connect", connect)
    monkeypatch.setattr(prep, "_database_exists", database_exists)
    monkeypatch.setattr(prep, "_external_session_count", external_sessions)
    monkeypatch.setattr(prep, "_set_connections", set_connections)
    monkeypatch.setattr(prep, "_drop_target", drop_target)
    monkeypatch.setattr(prep, "_create_target", create_target)
    monkeypatch.setattr(prep, "_check_permissions", check_permissions)
    monkeypatch.setattr(prep, "_verify_database", verify_database)
    monkeypatch.setattr(prep, "_assert_maintenance", noop)
    monkeypatch.setattr(prep, "_migrate", migrate)
    monkeypatch.setattr(prep, "_seed", seed)
    return srv


def _index(calls: list, item) -> int:
    return calls.index(item)


# ---------------------------------------------------------------- normal mode: existing target


def test_existing_target_is_disabled_checked_dropped_and_recreated_in_order(server: FakeServer) -> None:
    assert prep.main([]) == prep.EXIT_OK

    calls = server.calls
    alter_off = _index(calls, ("alter", False))
    drop = _index(calls, "drop")
    create = _index(calls, "create")
    assert alter_off < drop < create
    # Session check happens before ALTER and again after it, both before the drop.
    assert calls[:alter_off].count("sessions") == 1
    assert calls[alter_off:drop].count("sessions") == 1
    assert ("alter", True) not in calls  # the new database keeps connections enabled by default
    assert "migrate" in calls and "seed" in calls


def test_existing_target_with_active_session_stops_before_any_change(server: FakeServer) -> None:
    server.sessions = 1

    assert prep.main([]) == prep.EXIT_FAILED

    assert ("alter", False) not in server.calls
    assert "drop" not in server.calls and "create" not in server.calls


def test_session_appearing_after_disable_restores_connections_and_does_not_drop(server: FakeServer) -> None:
    server.sessions_after_disable = 1

    assert prep.main([]) == prep.EXIT_FAILED

    assert ("alter", False) in server.calls
    assert ("alter", True) in server.calls  # restored
    assert "drop" not in server.calls
    assert server.connections_allowed is True


def test_error_before_drop_restores_connections(server: FakeServer) -> None:
    server.fail_on = {"drop"}

    assert prep.main([]) == prep.EXIT_FAILED

    assert ("alter", True) in server.calls
    assert "create" not in server.calls


def test_failed_restore_prints_the_exact_restore_command(server: FakeServer, capsys) -> None:
    server.fail_on = {"drop", "restore"}

    assert prep.main([]) == prep.EXIT_FAILED

    assert prep.RECOVERY_RESTORE_COMMAND in capsys.readouterr().out


def test_drop_then_create_failure_reports_missing_database_and_never_alters_it(
    server: FakeServer, capsys
) -> None:
    server.fail_on = {"create"}

    assert prep.main([]) == prep.EXIT_FAILED

    out = capsys.readouterr().out
    assert "drop" in server.calls
    assert ("alter", True) not in server.calls  # the old database is gone; nothing to restore
    assert "no longer exists" in out
    assert prep.RECOVERY_CREATE_COMMAND in out
    assert '-d postgres' in prep.RECOVERY_CREATE_COMMAND
    # Recovery never suggests touching the original database.
    assert "CREATE DATABASE admin_dashboard;" not in out
    assert "CREATE DATABASE admin_dashboard\"" not in out


# ---------------------------------------------------------------- normal mode: missing target


def test_missing_target_is_created_without_alter_or_drop(monkeypatch, env_files) -> None:
    srv = _install(monkeypatch, FakeServer(exists=False))

    assert prep.main([]) == prep.EXIT_OK

    assert "create" in srv.calls
    assert not any(isinstance(call, tuple) and call[0] == "alter" for call in srv.calls)
    assert "drop" not in srv.calls
    assert srv.calls.index("exists") < srv.calls.index("create")


def test_missing_target_that_appears_before_creation_is_left_alone(monkeypatch, env_files) -> None:
    srv = _install(monkeypatch, FakeServer(exists=False))
    srv.race_on_recheck = True

    assert prep.main([]) == prep.EXIT_FAILED

    assert "create" not in srv.calls
    assert not any(isinstance(call, tuple) and call[0] == "alter" for call in srv.calls)
    assert "drop" not in srv.calls


def test_missing_target_with_insufficient_permissions_changes_nothing(monkeypatch, env_files) -> None:
    srv = _install(monkeypatch, FakeServer(exists=False))
    srv.perms_ok = False

    assert prep.main([]) == prep.EXIT_FAILED

    assert "create" not in srv.calls


def test_existing_target_with_insufficient_permissions_changes_nothing(server: FakeServer) -> None:
    server.perms_ok = False

    assert prep.main([]) == prep.EXIT_FAILED

    assert not any(isinstance(call, tuple) and call[0] == "alter" for call in server.calls)
    assert "drop" not in server.calls and "create" not in server.calls


# ---------------------------------------------------------------- check mode (read-only)


def test_check_mode_with_existing_target_changes_nothing(server: FakeServer, capsys) -> None:
    assert prep.main(["--check"]) == prep.EXIT_OK

    assert ("verify", TARGET) in server.calls
    assert not any(isinstance(call, tuple) and call[0] == "alter" for call in server.calls)
    assert not {"drop", "create", "migrate", "seed"} & set(server.calls)
    assert "Check mode made no changes." in capsys.readouterr().out


def test_check_mode_with_missing_target_changes_nothing(monkeypatch, env_files) -> None:
    srv = _install(monkeypatch, FakeServer(exists=False))

    assert prep.main(["--check"]) == prep.EXIT_OK

    assert not {"drop", "create", "migrate", "seed"} & set(srv.calls)


# ---------------------------------------------------------------- name refusals (exact target only)


@pytest.mark.parametrize(
    "name",
    [
        "production_e2e",
        "admin_dashboard",
        "admin_dashboard_test",
        "Admin_Dashboard_E2E",
        "ADMIN_DASHBOARD_E2E",
        "admin_dashboard_e2e_copy",
        "admin_dashboard_e2e ",
        "",
    ],
)
def test_every_non_exact_name_is_refused_in_check_mode(server: FakeServer, name: str, capsys) -> None:
    assert prep.main(["--check", "--database", name]) == prep.EXIT_REFUSED

    assert server.calls == []
    assert "Refusing" in capsys.readouterr().out


@pytest.mark.parametrize("name", ["production_e2e", "admin_dashboard", "admin_dashboard_e2e_copy"])
def test_every_non_exact_name_is_refused_in_normal_mode(server: FakeServer, name: str) -> None:
    assert prep.main(["--database", name]) == prep.EXIT_REFUSED

    assert server.calls == []


# ---------------------------------------------------------------- real .env protection


def test_real_env_pointing_at_target_is_refused(monkeypatch, env_files, server: FakeServer) -> None:
    (env_files / ".env").write_text(f"DB_NAME={TARGET}\n", encoding="utf-8")

    assert prep.main(["--check"]) == prep.EXIT_REFUSED
    assert server.calls == []


def test_missing_real_env_is_refused(monkeypatch, env_files, server: FakeServer) -> None:
    monkeypatch.setattr(prep, "REAL_ENV_FILE", env_files / "does_not_exist.env")

    assert prep.main(["--check"]) == prep.EXIT_REFUSED
    assert server.calls == []


def test_real_env_without_db_name_is_refused(monkeypatch, env_files, server: FakeServer) -> None:
    (env_files / ".env").write_text("JWT_SECRET_KEY=x\n", encoding="utf-8")

    assert prep.main(["--check"]) == prep.EXIT_REFUSED
    assert server.calls == []


def test_env_file_is_refused_in_normal_mode(env_files, server: FakeServer) -> None:
    alt = env_files / "alt.env"
    alt.write_text("DB_NAME=admin_dashboard\n", encoding="utf-8")

    assert prep.main(["--env-file", str(alt)]) == prep.EXIT_REFUSED
    assert server.calls == []


def test_env_file_pointing_at_target_is_refused_in_check_mode(env_files, server: FakeServer) -> None:
    alt = env_files / "alt.env"
    alt.write_text(f"DB_NAME={TARGET}\n", encoding="utf-8")

    assert prep.main(["--check", "--env-file", str(alt)]) == prep.EXIT_REFUSED
    assert server.calls == []


def test_env_file_cannot_replace_the_real_env_check(monkeypatch, env_files, server: FakeServer) -> None:
    # The alternate file looks safe, but the real .env points at the target: still refused.
    (env_files / ".env").write_text(f"DB_NAME={TARGET}\n", encoding="utf-8")
    alt = env_files / "alt.env"
    alt.write_text("DB_NAME=admin_dashboard\n", encoding="utf-8")

    assert prep.main(["--check", "--env-file", str(alt)]) == prep.EXIT_REFUSED
    assert server.calls == []


def test_real_env_is_checked_even_when_env_file_is_valid(env_files, server: FakeServer) -> None:
    alt = env_files / "alt.env"
    alt.write_text("DB_NAME=admin_dashboard\n", encoding="utf-8")

    assert prep.main(["--check", "--env-file", str(alt)]) == prep.EXIT_OK


# ---------------------------------------------------------------- password and secrets


def test_seed_password_is_required_in_normal_mode(monkeypatch, server: FakeServer, capsys) -> None:
    monkeypatch.delenv("SEED_ADMIN_PASSWORD")

    assert prep.main([]) == prep.EXIT_REFUSED
    assert server.calls == []


def test_short_seed_password_is_refused_and_not_printed(monkeypatch, server: FakeServer, capsys) -> None:
    monkeypatch.setenv("SEED_ADMIN_PASSWORD", "short")

    assert prep.main([]) == prep.EXIT_REFUSED
    captured = capsys.readouterr()
    assert "short" not in captured.out + captured.err
    assert server.calls == []


def test_secrets_are_never_printed(server: FakeServer, capsys) -> None:
    server.fail_on = {"create"}  # forces the most message-heavy path

    prep.main([])

    captured = capsys.readouterr()
    text = captured.out + captured.err
    assert SEED_PASSWORD_VALUE not in text
    assert DB_PASSWORD_VALUE not in text
    assert "postgresql://" not in text
    assert "postgresql+psycopg" not in text
    assert "password=" not in text.lower()


def test_db_name_is_fixed_to_target_before_settings_are_read(monkeypatch, env_files, server: FakeServer) -> None:
    monkeypatch.setenv("DB_NAME", "admin_dashboard")

    prep.main(["--check"])

    import os

    assert os.environ["DB_NAME"] == TARGET


# ---------------------------------------------------------------- SQL construction


def test_permission_query_uses_usage_not_member() -> None:
    assert "'USAGE'" in prep.PERMISSIONS_EXISTING_SQL
    assert "'MEMBER'" not in prep.PERMISSIONS_EXISTING_SQL


def test_session_query_excludes_the_checking_connection() -> None:
    assert "pid <> pg_backend_pid()" in prep.SESSIONS_SQL


def test_destructive_statements_use_identifiers_for_the_exact_target_only() -> None:
    conn = FakeConnection()

    prep._set_connections(conn, allow=False)
    prep._drop_target(conn)
    prep._create_target(conn)

    assert len(conn.statements) == 3
    for statement in conn.statements:
        assert isinstance(statement, sql.Composed)
        assert TARGET in repr(statement)
        assert "admin_dashboard\"" not in repr(statement)
        assert "admin_dashboard'" not in repr(statement)
    assert "ALLOW_CONNECTIONS" in repr(conn.statements[0])
    assert "false" in repr(conn.statements[0])
