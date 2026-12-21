from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy.orm import Session, sessionmaker

from app.models import AdminRole, Notification, Order, OrderStatus, Product, User, UserStatus

SUMMARY_URL = "/dashboard/summary"


def _save(session_factory: sessionmaker[Session], *objects: object) -> list[int]:
    """Insert rows and return their ids in the same order."""
    with session_factory() as session:
        session.add_all(objects)
        session.commit()
        return [obj.id for obj in objects]  # type: ignore[attr-defined]


def _user(email: str, status: str = UserStatus.ACTIVE.value) -> User:
    return User(name=email.split("@")[0], email=email, status=status)


def _product(name: str, stock: int, category: str = "Mugs") -> Product:
    return Product(name=name, description=None, price=Decimal("9.99"), stock=stock, category=category)


def _order(user_id: int, status: str, created_at: datetime) -> Order:
    return Order(user_id=user_id, total_amount=Decimal("10.00"), status=status, created_at=created_at)


def _notification(admin_id: int, title: str, is_read: bool = False) -> Notification:
    return Notification(admin_id=admin_id, title=title, message="Details", is_read=is_read)


@pytest.fixture
def viewer_headers(make_admin, auth_header):
    return auth_header(make_admin("viewer-dash@example.com", role=AdminRole.VIEWER))


def test_empty_database_returns_zero_counts_and_empty_lists(client, viewer_headers) -> None:
    response = client.get(SUMMARY_URL, headers=viewer_headers)

    assert response.status_code == 200
    body = response.json()
    assert body["counts"] == {
        "total_users": 0,
        "active_users": 0,
        "total_products": 0,
        "low_stock_products": 0,
        "orders_today": 0,
        "pending_orders": 0,
        "unread_notifications": 0,
    }
    assert body["recent_orders"] == []
    assert body["low_stock_products"] == []
    assert body["recent_unread_notifications"] == []


def test_counts_match_database_records(client, make_admin, auth_header, session_factory) -> None:
    caller = make_admin("caller@example.com", role=AdminRole.ADMIN)
    other = make_admin("other@example.com", role=AdminRole.VIEWER)
    headers = auth_header(caller)

    user_a, user_b, _blocked = _save(
        session_factory,
        _user("a@example.com"),
        _user("b@example.com"),
        _user("blocked@example.com", status=UserStatus.BLOCKED.value),
    )
    _save(
        session_factory,
        _product("Mug A", stock=0),
        _product("Mug B", stock=5),
        _product("Mug C", stock=50),
    )

    now = datetime.now(UTC)
    _save(
        session_factory,
        _order(user_a, OrderStatus.PENDING.value, now),
        _order(user_b, OrderStatus.PAID.value, now),
        _order(user_a, OrderStatus.PENDING.value, now - timedelta(days=1)),
    )
    _save(
        session_factory,
        _notification(caller.id, "Unread A"),
        _notification(caller.id, "Unread B"),
        _notification(caller.id, "Already read", is_read=True),
        _notification(other.id, "Someone else's"),
    )

    body = client.get(SUMMARY_URL, headers=headers).json()

    assert body["counts"] == {
        "total_users": 3,
        "active_users": 2,
        "total_products": 3,
        "low_stock_products": 2,
        "orders_today": 2,
        "pending_orders": 2,
        "unread_notifications": 2,
    }


def test_recent_orders_include_customer_name_and_are_newest_first(client, viewer_headers, session_factory) -> None:
    (user_id,) = _save(session_factory, _user("buyer@example.com"))
    now = datetime.now(UTC)
    older_id, newer_id = _save(
        session_factory,
        _order(user_id, OrderStatus.PAID.value, now - timedelta(hours=2)),
        _order(user_id, OrderStatus.SHIPPED.value, now),
    )

    orders = client.get(SUMMARY_URL, headers=viewer_headers).json()["recent_orders"]

    assert [order["id"] for order in orders] == [newer_id, older_id]
    assert orders[0]["customer_name"] == "buyer"
    assert orders[0]["status"] == OrderStatus.SHIPPED.value


def test_recent_orders_are_limited_to_ten(client, viewer_headers, session_factory) -> None:
    (user_id,) = _save(session_factory, _user("many@example.com"))
    now = datetime.now(UTC)
    _save(
        session_factory,
        *[_order(user_id, OrderStatus.PENDING.value, now - timedelta(minutes=i)) for i in range(12)],
    )

    body = client.get(SUMMARY_URL, headers=viewer_headers).json()

    assert len(body["recent_orders"]) == 10
    assert body["counts"]["pending_orders"] == 12


def test_low_stock_list_is_limited_to_five_but_count_is_complete(client, viewer_headers, session_factory) -> None:
    _save(session_factory, *[_product(f"Low {i}", stock=i) for i in range(7)], _product("Plenty", stock=40))

    body = client.get(SUMMARY_URL, headers=viewer_headers).json()

    assert body["counts"]["low_stock_products"] == 6
    assert body["counts"]["total_products"] == 8
    assert len(body["low_stock_products"]) == 5
    assert [product["stock"] for product in body["low_stock_products"]] == [0, 1, 2, 3, 4]


def test_notifications_are_scoped_to_caller_and_limited(client, make_admin, auth_header, session_factory) -> None:
    caller = make_admin("notified@example.com", role=AdminRole.VIEWER)
    other = make_admin("elsewhere@example.com", role=AdminRole.VIEWER)
    _save(session_factory, *[_notification(caller.id, f"Alert {i}") for i in range(7)])
    _save(session_factory, _notification(other.id, "Not for caller"))

    body = client.get(SUMMARY_URL, headers=auth_header(caller)).json()

    assert body["counts"]["unread_notifications"] == 7
    assert len(body["recent_unread_notifications"]) == 5
    assert all(item["admin_id"] == caller.id for item in body["recent_unread_notifications"])
    assert all(item["title"] != "Not for caller" for item in body["recent_unread_notifications"])


def test_viewer_can_read_the_summary(client, viewer_headers) -> None:
    assert client.get(SUMMARY_URL, headers=viewer_headers).status_code == 200


def test_admin_can_read_the_summary(client, make_admin, auth_header) -> None:
    headers = auth_header(make_admin("regular-admin@example.com", role=AdminRole.ADMIN))
    assert client.get(SUMMARY_URL, headers=headers).status_code == 200


def test_summary_requires_authentication(client) -> None:
    assert client.get(SUMMARY_URL).status_code == 401


def test_inactive_admin_cannot_read_the_summary(client, make_admin, auth_header) -> None:
    headers = auth_header(make_admin("inactive@example.com", role=AdminRole.VIEWER, is_active=False))
    assert client.get(SUMMARY_URL, headers=headers).status_code == 401
