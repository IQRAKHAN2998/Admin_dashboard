"""Admin management (super admins only): list, read, update, and the protection rules.

The concurrency test needs PostgreSQL. It runs only with RUN_DB_TESTS=1 and uses the database
named by TEST_DB_NAME (default admin_dashboard_test). It drops and recreates that database's
public schema, so the name must end in _test.
"""
import os
import threading
from collections.abc import Iterator
from threading import Thread

import pytest
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import sessionmaker

from app.core.config import ENV_FILE, get_settings
from app.core.security import hash_password
from app.db.base import Base
from app.models import Admin, AdminRole
from app.schemas.admin import AdminUpdate
from app.services import admin_service
from app.services.errors import ConflictError

PASSWORD = "Correct-horse-1"


class _TestDatabaseSettings(BaseSettings):
    """Reads TEST_DB_NAME from the environment or .env, as in test_migrations.py."""

    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")

    test_db_name: str = "admin_dashboard_test"


@pytest.fixture
def super_admin(make_admin) -> Admin:
    return make_admin("root@example.com", role=AdminRole.SUPER_ADMIN)


@pytest.fixture
def super_headers(super_admin, auth_header):
    return auth_header(super_admin)


@pytest.fixture
def admin_headers(make_admin, auth_header):
    return auth_header(make_admin("ops@example.com", role=AdminRole.ADMIN))


@pytest.fixture
def viewer_headers(make_admin, auth_header):
    return auth_header(make_admin("viewer@example.com", role=AdminRole.VIEWER))


# ---------- Access control ----------

def test_admin_management_requires_authentication(client) -> None:
    assert client.get("/admins").status_code == 401
    assert client.get("/admins/1").status_code == 401
    assert client.patch("/admins/1", json={"name": "x"}).status_code == 401


def test_only_super_admins_can_list_admins(client, admin_headers, viewer_headers, super_headers) -> None:
    assert client.get("/admins", headers=admin_headers).status_code == 403
    assert client.get("/admins", headers=viewer_headers).status_code == 403
    assert client.get("/admins", headers=super_headers).status_code == 200


def test_only_super_admins_can_read_one_admin(client, admin_headers, make_admin) -> None:
    target = make_admin("target@example.com")
    assert client.get(f"/admins/{target.id}", headers=admin_headers).status_code == 403


def test_only_super_admins_can_update_admins(client, admin_headers, make_admin) -> None:
    target = make_admin("frank@example.com", role=AdminRole.VIEWER)
    response = client.patch(f"/admins/{target.id}", json={"role": "admin"}, headers=admin_headers)

    assert response.status_code == 403
    assert client.get(f"/admins/{target.id}", headers=admin_headers).status_code == 403


# ---------- List and read ----------

def test_list_filters_searches_and_paginates(client, super_headers, make_admin) -> None:
    make_admin("alice@example.com", role=AdminRole.ADMIN, name="Alice")
    make_admin("bob@example.com", role=AdminRole.VIEWER, is_active=False, name="Bob")
    make_admin("carol@example.com", role=AdminRole.VIEWER, name="Carol")

    everyone = client.get("/admins?page_size=2", headers=super_headers).json()
    assert everyone["total"] == 4
    assert len(everyone["items"]) == 2
    assert all("hashed_password" not in item for item in everyone["items"])

    viewers = client.get("/admins?role=viewer", headers=super_headers).json()
    assert viewers["total"] == 2

    inactive = client.get("/admins?is_active=false", headers=super_headers).json()
    assert inactive["total"] == 1
    assert inactive["items"][0]["email"] == "bob@example.com"

    found = client.get("/admins?search=alice", headers=super_headers).json()
    assert found["total"] == 1


def test_get_admin_returns_public_fields_only(client, super_headers, make_admin) -> None:
    target = make_admin("dana@example.com")
    response = client.get(f"/admins/{target.id}", headers=super_headers)

    assert response.status_code == 200
    assert response.json()["email"] == "dana@example.com"
    assert "hashed_password" not in response.json()


def test_get_missing_admin_returns_404(client, super_headers) -> None:
    response = client.get("/admins/9999", headers=super_headers)
    assert response.status_code == 404
    assert response.json() == {"detail": "Admin not found"}


# ---------- Update: fields and validation ----------

def test_super_admin_updates_name_role_and_status(client, super_headers, make_admin) -> None:
    target = make_admin("erin@example.com", role=AdminRole.VIEWER)
    response = client.patch(
        f"/admins/{target.id}",
        json={"name": "Erin Q", "role": "admin", "is_active": False},
        headers=super_headers,
    )

    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "Erin Q"
    assert body["role"] == "admin"
    assert body["is_active"] is False


def test_partial_update_changes_only_sent_fields(client, super_headers, make_admin) -> None:
    target = make_admin("gus@example.com", role=AdminRole.VIEWER, name="Gus")
    response = client.patch(f"/admins/{target.id}", json={"role": "admin"}, headers=super_headers)

    assert response.status_code == 200
    assert response.json()["name"] == "Gus"
    assert response.json()["role"] == "admin"


def test_update_rejects_invalid_values_with_field_errors(client, super_headers, make_admin) -> None:
    target = make_admin("hank@example.com")
    response = client.patch(f"/admins/{target.id}", json={"role": "root", "name": "   "}, headers=super_headers)

    assert response.status_code == 422
    body = response.json()
    assert body["detail"] == "Request validation failed"
    assert {error["field"] for error in body["errors"]} == {"role", "name"}


def test_null_role_is_rejected(client, super_headers, make_admin) -> None:
    target = make_admin("ivy@example.com")
    response = client.patch(f"/admins/{target.id}", json={"role": None}, headers=super_headers)

    assert response.status_code == 422
    assert response.json()["errors"][0]["field"] == "role"


def test_update_unknown_admin_returns_404(client, super_headers) -> None:
    response = client.patch("/admins/9999", json={"name": "Nobody"}, headers=super_headers)
    assert response.status_code == 404


# ---------- Self-protection ----------

def test_super_admin_cannot_demote_themselves(client, super_headers, super_admin) -> None:
    response = client.patch(f"/admins/{super_admin.id}", json={"role": "admin"}, headers=super_headers)

    assert response.status_code == 409
    assert response.json() == {"detail": admin_service.SELF_DEMOTION_MESSAGE}
    assert client.get(f"/admins/{super_admin.id}", headers=super_headers).json()["role"] == "super_admin"


def test_super_admin_cannot_deactivate_themselves(client, super_headers, super_admin) -> None:
    response = client.patch(f"/admins/{super_admin.id}", json={"is_active": False}, headers=super_headers)

    assert response.status_code == 409
    assert response.json() == {"detail": admin_service.SELF_DEACTIVATION_MESSAGE}
    assert client.get(f"/admins/{super_admin.id}", headers=super_headers).json()["is_active"] is True


def test_super_admin_can_keep_their_own_role_and_change_their_name(client, super_headers, super_admin) -> None:
    response = client.patch(
        f"/admins/{super_admin.id}",
        json={"name": "Root Account", "role": "super_admin"},
        headers=super_headers,
    )
    assert response.status_code == 200
    assert response.json()["name"] == "Root Account"
    assert response.json()["role"] == "super_admin"


# ---------- Last active super admin ----------

def test_one_super_admin_can_demote_another_while_one_remains(client, super_headers, make_admin) -> None:
    second = make_admin("second@example.com", role=AdminRole.SUPER_ADMIN)
    response = client.patch(f"/admins/{second.id}", json={"role": "viewer"}, headers=super_headers)
    assert response.status_code == 200
    assert response.json()["role"] == "viewer"


def test_one_super_admin_can_deactivate_another_while_one_remains(client, super_headers, make_admin) -> None:
    second = make_admin("third@example.com", role=AdminRole.SUPER_ADMIN)
    response = client.patch(f"/admins/{second.id}", json={"is_active": False}, headers=super_headers)
    assert response.status_code == 200
    assert response.json()["is_active"] is False


def test_stale_super_admin_cannot_change_admins_after_losing_access(
    session_factory, make_admin
) -> None:
    """The actor was authenticated as a super admin, but another request demoted them before this change.

    The actor object still says super_admin, so the check must use the database state instead.
    """
    actor = make_admin("stale@example.com", role=AdminRole.SUPER_ADMIN)
    target = make_admin("target@example.com", role=AdminRole.SUPER_ADMIN)

    with session_factory() as session:
        session.get(Admin, actor.id).role = AdminRole.VIEWER.value
        session.commit()

    with session_factory() as session:
        with pytest.raises(ConflictError) as info:
            admin_service.update_admin(
                session,
                actor=actor,
                admin_id=target.id,
                data=AdminUpdate(role=AdminRole.VIEWER),
            )
    assert str(info.value) == admin_service.ACTOR_REVOKED_MESSAGE

    with session_factory() as session:
        assert session.get(Admin, target.id).role == AdminRole.SUPER_ADMIN.value


# ---------- Concurrency (PostgreSQL only) ----------

@pytest.fixture
def postgres_session_factory(monkeypatch: pytest.MonkeyPatch) -> Iterator[sessionmaker]:
    if os.getenv("RUN_DB_TESTS") != "1":
        pytest.skip("Set RUN_DB_TESTS=1 to run the PostgreSQL concurrency test")

    test_db_name = _TestDatabaseSettings().test_db_name
    if not test_db_name.endswith("_test"):
        pytest.fail("TEST_DB_NAME must end in '_test'. Refusing to drop schemas in this database.")

    monkeypatch.setenv("DB_NAME", test_db_name)
    get_settings.cache_clear()

    engine = create_engine(get_settings().database_url)
    with engine.begin() as connection:
        connection.execute(text("DROP SCHEMA IF EXISTS public CASCADE"))
        connection.execute(text("CREATE SCHEMA public"))
    Base.metadata.create_all(engine)

    yield sessionmaker(bind=engine, expire_on_commit=False)

    engine.dispose()
    get_settings.cache_clear()


def test_concurrent_demotions_cannot_remove_every_active_super_admin(postgres_session_factory) -> None:
    with postgres_session_factory() as session:
        first = Admin(
            name="First",
            email="first@example.com",
            hashed_password=hash_password(PASSWORD),
            role=AdminRole.SUPER_ADMIN.value,
            is_active=True,
        )
        second = Admin(
            name="Second",
            email="second@example.com",
            hashed_password=hash_password(PASSWORD),
            role=AdminRole.SUPER_ADMIN.value,
            is_active=True,
        )
        session.add_all([first, second])
        session.commit()
        first_id, second_id = first.id, second.id

    start = threading.Barrier(2)
    outcomes: dict[str, str] = {}

    def demote_other(actor_id: int, target_id: int, label: str) -> None:
        with postgres_session_factory() as session:
            actor = session.get(Admin, actor_id)
            start.wait()
            try:
                admin_service.update_admin(
                    session,
                    actor=actor,
                    admin_id=target_id,
                    data=AdminUpdate(role=AdminRole.VIEWER),
                )
                outcomes[label] = "updated"
            except ConflictError:
                outcomes[label] = "rejected"
            except Exception as exc:  # reported below so a crash is visible, not silently ignored
                outcomes[label] = f"error: {type(exc).__name__}"

    threads = [
        Thread(target=demote_other, args=(first_id, second_id, "first")),
        Thread(target=demote_other, args=(second_id, first_id, "second")),
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=30)

    assert sorted(outcomes.values()) == ["rejected", "updated"]

    with postgres_session_factory() as session:
        remaining = session.scalars(
            select(Admin).where(Admin.role == AdminRole.SUPER_ADMIN.value, Admin.is_active.is_(True))
        ).all()
    assert len(remaining) == 1
