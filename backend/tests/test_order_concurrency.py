"""Concurrency tests for order stock and the payment limit. PostgreSQL only.

Skipped unless RUN_DB_TESTS=1.

DESTRUCTIVE: each test drops and recreates the public schema of the database named by
TEST_DB_NAME, then runs `alembic upgrade head` on it. Before anything is dropped, the
fixture checks that:
  1. TEST_DB_NAME ends in "_test";
  2. TEST_DB_NAME differs from the development DB_NAME;
  3. the live connection reports TEST_DB_NAME as current_database().
The development database is never connected to and never modified by these tests.

Run from the backend folder:
  RUN_DB_TESTS=1 python -m pytest tests/test_order_concurrency.py -v
"""

import os
import threading
import time
from collections.abc import Callable, Iterator
from decimal import Decimal
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from pydantic import ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import create_engine, select, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import NullPool

import app.models  # noqa: F401  (registers every table on Base.metadata)
from app.core.config import ENV_FILE, Settings, get_settings
from app.models import (
    Order,
    OrderItem,
    PaymentMethod,
    Product,
    Transaction,
    TransactionStatus,
    User,
    UserStatus,
)
from app.schemas.order import OrderCreate, OrderItemCreate, TransactionCreate
from app.services import order_service
from app.services.errors import ConflictError

BACKEND_DIR = Path(__file__).resolve().parents[1]

ROUNDS = 3
CUSTOMERS = 2  # competing customers for the last unit
PAYMENT_WORKERS = 5  # competing payments of 10.00 against a 25.00 order
THREAD_TIMEOUT_SECONDS = 60


class _TestDatabaseSettings(BaseSettings):
    """Reads TEST_DB_NAME from the environment or .env. Same approach as test_migrations.py."""

    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")

    test_db_name: str = "admin_dashboard_test"


def _alembic_config() -> Config:
    config = Config()
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    return config


def _load_development_settings() -> Settings:
    """Load settings from .env or the environment. Fails with a clear message if a required value is missing."""
    try:
        return Settings()
    except ValidationError as exc:
        missing = sorted({str(error["loc"][0]) for error in exc.errors() if error["type"] == "missing"})
        if missing:
            names = ", ".join(name.upper() for name in missing)
            pytest.fail(
                f"Missing required settings: {names}. Add them to {ENV_FILE}, "
                "or set them in the environment, then run the tests again."
            )
        raise


@pytest.fixture
def live_database(monkeypatch: pytest.MonkeyPatch) -> Iterator[Engine]:
    """Give the test an empty, fully migrated public schema in the TEST database only."""
    if os.getenv("RUN_DB_TESTS") != "1":
        pytest.skip("Set RUN_DB_TESTS=1 to run concurrency tests against the PostgreSQL test database")

    test_db_name = _TestDatabaseSettings().test_db_name.strip()
    # Read the development name before the test name is substituted below.
    development_db_name = _load_development_settings().db_name.strip()

    # Safety check 1: the name must look like a test database.
    if not test_db_name.endswith("_test"):
        pytest.fail("TEST_DB_NAME must end in '_test'. Refusing to drop schemas in this database.")
    # Safety check 2: the test database must not be the development database.
    if test_db_name.lower() == development_db_name.lower():
        pytest.fail("TEST_DB_NAME must differ from DB_NAME. Refusing to drop schemas in the development database.")

    # Point the app and Alembic at the test database for this test only.
    monkeypatch.setenv("DB_NAME", test_db_name)
    get_settings.cache_clear()

    engine = create_engine(get_settings().database_url, poolclass=NullPool)
    try:
        # Safety check 3: confirm the live connection really is the test database before dropping anything.
        with engine.connect() as connection:
            connected_to = connection.execute(text("SELECT current_database()")).scalar_one()
        if connected_to != test_db_name:
            pytest.fail(f"Connected to {connected_to!r}, not the test database. Nothing was changed.")

        with engine.begin() as connection:
            connection.execute(text("SET lock_timeout = '10s'"))
            connection.execute(text("DROP SCHEMA IF EXISTS public CASCADE"))
            connection.execute(text("CREATE SCHEMA public"))
        command.upgrade(_alembic_config(), "head")

        yield engine
    finally:
        engine.dispose()
        get_settings.cache_clear()


def _session_factory(engine: Engine) -> sessionmaker[Session]:
    # Same session settings as app/db/session.py.
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def _seed_product(factory: sessionmaker[Session], *, stock: int, price: str) -> int:
    with factory() as session:
        product = Product(
            name=f"Mug {uuid4().hex[:8]}",
            category="kitchen",
            price=Decimal(price),
            stock=stock,
        )
        session.add(product)
        session.commit()
        return product.id


def _seed_user(factory: sessionmaker[Session]) -> int:
    with factory() as session:
        user = User(
            name="Customer",
            email=f"{uuid4().hex}@example.com",
            status=UserStatus.ACTIVE.value,
        )
        session.add(user)
        session.commit()
        return user.id


def _run_concurrently(count: int, task: Callable[[int], None]) -> list[str]:
    """Start `count` threads at the same moment. Each returns "ok", "conflict", or "error: ...".

    Unexpected exceptions are recorded, never swallowed, so the assertions fail loudly.
    """
    barrier = threading.Barrier(count)
    outcomes = [""] * count

    def worker(index: int) -> None:
        try:
            barrier.wait(timeout=THREAD_TIMEOUT_SECONDS)
            task(index)
            outcomes[index] = "ok"
        except ConflictError:
            outcomes[index] = "conflict"
        except Exception as exc:  # recorded, asserted on below
            outcomes[index] = f"error: {exc!r}"

    threads = [threading.Thread(target=worker, args=(index,), daemon=True) for index in range(count)]
    # One shared deadline, set before any thread starts, so the total wait is bounded.
    deadline = time.monotonic() + THREAD_TIMEOUT_SECONDS
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(max(0.0, deadline - time.monotonic()))
    assert not any(thread.is_alive() for thread in threads), "a worker thread did not finish"
    return outcomes


def test_last_unit_goes_to_exactly_one_customer(live_database: Engine) -> None:
    factory = _session_factory(live_database)

    for round_number in range(ROUNDS):
        product_id = _seed_product(factory, stock=1, price="12.50")
        user_ids = [_seed_user(factory) for _ in range(CUSTOMERS)]

        def place_order(index: int) -> None:
            with factory() as session:
                order_service.create_order(
                    session,
                    OrderCreate(
                        user_id=user_ids[index],
                        items=[OrderItemCreate(product_id=product_id, quantity=1)],
                    ),
                )

        outcomes = _run_concurrently(CUSTOMERS, place_order)
        assert sorted(outcomes) == ["conflict", "ok"], f"round {round_number}: {outcomes}"

        with factory() as session:
            stock = session.get(Product, product_id).stock
            order_items = session.scalars(select(OrderItem).where(OrderItem.product_id == product_id)).all()
            orders = session.scalars(select(Order).where(Order.user_id.in_(user_ids))).all()

        assert stock == 0, f"round {round_number}: stock went to {stock}"
        assert len(order_items) == 1, f"round {round_number}: {len(order_items)} order lines"
        assert len(orders) == 1, f"round {round_number}: {len(orders)} orders"


def test_concurrent_payments_never_exceed_the_order_total(live_database: Engine) -> None:
    factory = _session_factory(live_database)

    for round_number in range(ROUNDS):
        product_id = _seed_product(factory, stock=10, price="12.50")
        user_id = _seed_user(factory)

        with factory() as session:
            order = order_service.create_order(
                session,
                OrderCreate(user_id=user_id, items=[OrderItemCreate(product_id=product_id, quantity=2)]),
            )
            order_id = order.id
            assert Decimal(str(order.total_amount)) == Decimal("25.00")

        def record_payment(_index: int) -> None:
            with factory() as session:
                order_service.record_transaction(
                    session,
                    order_id,
                    TransactionCreate(
                        amount=Decimal("10.00"),
                        payment_method=PaymentMethod.CARD,
                        status=TransactionStatus.SUCCEEDED,
                    ),
                )

        outcomes = _run_concurrently(PAYMENT_WORKERS, record_payment)
        # 25.00 can hold two 10.00 payments (20.00), never three.
        assert sorted(outcomes) == ["conflict"] * 3 + ["ok"] * 2, f"round {round_number}: {outcomes}"

        with factory() as session:
            succeeded_amounts = session.scalars(
                select(Transaction.amount).where(
                    Transaction.order_id == order_id,
                    Transaction.status == TransactionStatus.SUCCEEDED.value,
                )
            ).all()

        total_succeeded = sum((Decimal(str(amount)) for amount in succeeded_amounts), Decimal("0.00"))
        assert len(succeeded_amounts) == 2, f"round {round_number}: {len(succeeded_amounts)} payments"
        assert total_succeeded == Decimal("20.00"), f"round {round_number}: {total_succeeded}"
        assert total_succeeded <= Decimal("25.00")
