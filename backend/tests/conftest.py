
import os
from collections.abc import Callable, Iterator

# Test-only defaults for runs that do not use a live PostgreSQL database.
# Live DB tests must load the real DB_PASSWORD from .env.
if os.getenv("RUN_DB_TESTS") != "1":
    os.environ.setdefault("DB_PASSWORD", "test-only-not-used-for-connections")

os.environ.setdefault("JWT_SECRET_KEY", "test-only-jwt-secret-key-of-sufficient-length")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.engine import Engine  # noqa: E402
from sqlalchemy.orm import Session, sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

import app.models  # noqa: E402,F401
from app.core.security import create_access_token, hash_password  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import get_db  # noqa: E402
from app.main import app as fastapi_app  # noqa: E402
from app.models import Admin, AdminRole  # noqa: E402

TEST_PASSWORD = "Correct-horse-1"


@pytest.fixture
def engine() -> Iterator[Engine]:
    """In-memory SQLite database, recreated for every test. No PostgreSQL needed."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    yield engine
    engine.dispose()


@pytest.fixture
def session_factory(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


@pytest.fixture
def client(session_factory: sessionmaker[Session]) -> Iterator[TestClient]:
    def override_get_db() -> Iterator[Session]:
        session = session_factory()
        try:
            yield session
        finally:
            session.close()

    fastapi_app.dependency_overrides[get_db] = override_get_db
    with TestClient(fastapi_app) as test_client:
        yield test_client
    fastapi_app.dependency_overrides.clear()


@pytest.fixture
def make_admin(session_factory: sessionmaker[Session]) -> Callable[..., Admin]:
    """Insert an admin row directly, with the password TEST_PASSWORD."""

    def _make(
        email: str,
        role: AdminRole = AdminRole.ADMIN,
        is_active: bool = True,
        name: str = "Test Admin",
    ) -> Admin:
        with session_factory() as session:
            admin = Admin(
                name=name,
                email=email,
                hashed_password=hash_password(TEST_PASSWORD),
                role=role.value,
                is_active=is_active,
            )
            session.add(admin)
            session.commit()
            session.refresh(admin)
            return admin

    return _make


@pytest.fixture
def auth_header() -> Callable[[Admin], dict[str, str]]:
    """Build an Authorization header carrying a valid token for the given admin."""

    def _header(admin: Admin) -> dict[str, str]:
        token = create_access_token(subject=str(admin.id), role=admin.role)
        return {"Authorization": f"Bearer {token}"}

    return _header
