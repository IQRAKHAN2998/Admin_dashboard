from decimal import Decimal

import pytest
from sqlalchemy import select

from app.models import AdminRole, Notification, Product, User
from app.models.enums import NotificationType


@pytest.fixture
def staff(make_admin):
    return {
        "super": make_admin("super@example.com", role=AdminRole.SUPER_ADMIN),
        "admin": make_admin("admin@example.com", role=AdminRole.ADMIN),
        "viewer": make_admin("viewer@example.com", role=AdminRole.VIEWER),
        "inactive": make_admin("inactive@example.com", role=AdminRole.ADMIN, is_active=False),
    }


@pytest.fixture
def actor(auth_header, staff):
    """Writes in these tests are made by an admin, so the admin is also a recipient."""
    return auth_header(staff["admin"])


@pytest.fixture
def super_headers(auth_header, staff):
    return auth_header(staff["super"])


def _seed_product(session_factory, *, stock: int, price: str = "10.00", name: str = "Mug") -> int:
    with session_factory() as db:
        product = Product(name=name, description=None, price=Decimal(price), stock=stock, category="Mugs")
        db.add(product)
        db.commit()
        return product.id


def _seed_customer(session_factory, *, email: str = "ada@example.com", status: str = "active") -> int:
    with session_factory() as db:
        user = User(name="Ada Lovelace", email=email, status=status)
        db.add(user)
        db.commit()
        return user.id


def _inbox(session_factory, admin_id: int, kind: NotificationType | None = None) -> list[Notification]:
    with session_factory() as db:
        statement = select(Notification).where(Notification.admin_id == admin_id)
        if kind is not None:
            statement = statement.where(Notification.type == kind.value)
        return list(db.scalars(statement.order_by(Notification.id)).all())


def _count(session_factory, admin_id: int, kind: NotificationType | None = None) -> int:
    return len(_inbox(session_factory, admin_id, kind))


def _place_order(client, headers, *, user_id: int, lines: list[tuple[int, int]]):
    response = client.post(
        "/orders",
        json={"user_id": user_id, "items": [{"product_id": pid, "quantity": qty} for pid, qty in lines]},
        headers=headers,
    )
    return response


# --- Large order -------------------------------------------------------------------------------


def test_large_order_notifies_each_active_super_admin_and_admin_exactly_once(
    client, session_factory, staff, actor
) -> None:
    customer = _seed_customer(session_factory)
    product = _seed_product(session_factory, stock=10, price="25000.00", name="Cabinet")

    response = _place_order(client, actor, user_id=customer, lines=[(product, 2)])

    assert response.status_code == 201, response.text
    for recipient in ("super", "admin"):
        assert _count(session_factory, staff[recipient].id, NotificationType.LARGE_ORDER) == 1
    assert _count(session_factory, staff["viewer"].id, NotificationType.LARGE_ORDER) == 0
    assert _count(session_factory, staff["inactive"].id, NotificationType.LARGE_ORDER) == 0


def test_order_just_below_the_threshold_is_not_a_large_order(client, session_factory, staff, actor) -> None:
    customer = _seed_customer(session_factory)
    product = _seed_product(session_factory, stock=10, price="49999.99", name="Chair")

    _place_order(client, actor, user_id=customer, lines=[(product, 1)])

    assert _count(session_factory, staff["super"].id, NotificationType.LARGE_ORDER) == 0


def test_order_exactly_at_the_threshold_is_a_large_order(client, session_factory, staff, actor) -> None:
    customer = _seed_customer(session_factory)
    product = _seed_product(session_factory, stock=10, price="50000.00", name="Sofa")

    _place_order(client, actor, user_id=customer, lines=[(product, 1)])

    assert _count(session_factory, staff["super"].id, NotificationType.LARGE_ORDER) == 1


# --- Low stock -----------------------------------------------------------------------------------


def test_low_stock_notifies_once_when_stock_crosses_to_five_or_below(client, session_factory, staff, actor) -> None:
    customer = _seed_customer(session_factory)
    product = _seed_product(session_factory, stock=7, name="Lamp")

    _place_order(client, actor, user_id=customer, lines=[(product, 2)])  # 7 -> 5: crosses
    assert _count(session_factory, staff["super"].id, NotificationType.LOW_STOCK) == 1
    assert _count(session_factory, staff["admin"].id, NotificationType.LOW_STOCK) == 1

    _place_order(client, actor, user_id=customer, lines=[(product, 1)])  # 5 -> 4: still low, no repeat
    assert _count(session_factory, staff["super"].id, NotificationType.LOW_STOCK) == 1


def test_stock_that_stays_above_five_does_not_notify(client, session_factory, staff, actor) -> None:
    customer = _seed_customer(session_factory)
    product = _seed_product(session_factory, stock=20, name="Vase")

    _place_order(client, actor, user_id=customer, lines=[(product, 3)])  # 20 -> 17

    assert _count(session_factory, staff["super"].id, NotificationType.LOW_STOCK) == 0


def test_product_update_that_drops_stock_to_low_notifies_once(client, session_factory, staff, actor) -> None:
    product = _seed_product(session_factory, stock=20, name="Rug")

    assert client.patch(f"/products/{product}", json={"stock": 4}, headers=actor).status_code == 200
    assert _count(session_factory, staff["super"].id, NotificationType.LOW_STOCK) == 1

    assert client.patch(f"/products/{product}", json={"stock": 3}, headers=actor).status_code == 200
    assert _count(session_factory, staff["super"].id, NotificationType.LOW_STOCK) == 1


def test_product_update_that_restocks_then_drops_again_notifies_again(client, session_factory, staff, actor) -> None:
    product = _seed_product(session_factory, stock=20, name="Rug")

    client.patch(f"/products/{product}", json={"stock": 4}, headers=actor)
    client.patch(f"/products/{product}", json={"stock": 50}, headers=actor)
    client.patch(f"/products/{product}", json={"stock": 2}, headers=actor)

    assert _count(session_factory, staff["super"].id, NotificationType.LOW_STOCK) == 2


def test_new_product_with_five_or_fewer_units_notifies(client, session_factory, staff, actor) -> None:
    response = client.post(
        "/products",
        json={"name": "Scarf", "price": "15.00", "stock": 5, "category": "Clothing"},
        headers=actor,
    )

    assert response.status_code == 201, response.text
    assert _count(session_factory, staff["super"].id, NotificationType.LOW_STOCK) == 1


def test_new_product_with_more_than_five_units_does_not_notify(client, session_factory, staff, actor) -> None:
    client.post(
        "/products",
        json={"name": "Hat", "price": "15.00", "stock": 6, "category": "Clothing"},
        headers=actor,
    )

    assert _count(session_factory, staff["super"].id, NotificationType.LOW_STOCK) == 0


# --- Failed payments ----------------------------------------------------------------------------


def test_failed_payment_notifies_once_per_recipient(client, session_factory, staff, actor) -> None:
    customer = _seed_customer(session_factory)
    product = _seed_product(session_factory, stock=10, name="Pen")
    order_id = _place_order(client, actor, user_id=customer, lines=[(product, 1)]).json()["id"]

    response = client.post(
        f"/orders/{order_id}/transactions",
        json={"amount": "10.00", "payment_method": "card", "status": "failed"},
        headers=actor,
    )

    assert response.status_code == 201, response.text
    for recipient in ("super", "admin"):
        assert _count(session_factory, staff[recipient].id, NotificationType.FAILED_PAYMENT) == 1
    assert _count(session_factory, staff["viewer"].id, NotificationType.FAILED_PAYMENT) == 0


def test_succeeded_and_pending_payments_do_not_notify(client, session_factory, staff, actor) -> None:
    customer = _seed_customer(session_factory)
    product = _seed_product(session_factory, stock=10, name="Pad")
    order_id = _place_order(client, actor, user_id=customer, lines=[(product, 1)]).json()["id"]

    client.post(
        f"/orders/{order_id}/transactions",
        json={"amount": "5.00", "payment_method": "cash", "status": "succeeded"},
        headers=actor,
    )
    client.post(
        f"/orders/{order_id}/transactions",
        json={"amount": "5.00", "payment_method": "cash", "status": "pending"},
        headers=actor,
    )

    assert _count(session_factory, staff["super"].id, NotificationType.FAILED_PAYMENT) == 0


# --- Customer account changes ----------------------------------------------------------------------


def test_customer_creation_notifies(client, session_factory, staff, actor) -> None:
    response = client.post(
        "/users",
        json={"name": "Grace Hopper", "email": "grace@example.com", "status": "active"},
        headers=actor,
    )

    assert response.status_code == 201, response.text
    assert _count(session_factory, staff["super"].id, NotificationType.ACCOUNT_CHANGE) == 1


def test_ordinary_profile_edit_does_not_notify(client, session_factory, staff, actor) -> None:
    customer = _seed_customer(session_factory)

    client.patch(f"/users/{customer}", json={"name": "Ada King"}, headers=actor)

    assert _count(session_factory, staff["super"].id, NotificationType.ACCOUNT_CHANGE) == 0


def test_status_changes_notify_and_repeating_the_same_status_does_not(client, session_factory, staff, actor) -> None:
    customer = _seed_customer(session_factory)

    client.patch(f"/users/{customer}", json={"status": "blocked"}, headers=actor)
    client.patch(f"/users/{customer}", json={"status": "blocked"}, headers=actor)
    client.patch(f"/users/{customer}", json={"status": "active"}, headers=actor)

    notes = _inbox(session_factory, staff["super"].id, NotificationType.ACCOUNT_CHANGE)
    assert [note.message for note in notes] == [
        "Ada Lovelace changed from active to blocked.",
        "Ada Lovelace changed from blocked to active.",
    ]


def test_customer_deletion_notifies(client, session_factory, staff, super_headers) -> None:
    customer = _seed_customer(session_factory)

    response = client.delete(f"/users/{customer}", headers=super_headers)

    assert response.status_code == 204, response.text
    assert _count(session_factory, staff["admin"].id, NotificationType.ACCOUNT_CHANGE) == 1


# --- Rollback: a failed operation leaves no notifications -----------------------------------------


def test_failed_order_rolls_back_its_low_stock_notifications(client, session_factory, staff, actor) -> None:
    customer = _seed_customer(session_factory)
    crossing = _seed_product(session_factory, stock=7, name="Crossing")
    short = _seed_product(session_factory, stock=1, name="Short")

    response = _place_order(client, actor, user_id=customer, lines=[(crossing, 2), (short, 5)])

    assert response.status_code == 409
    assert _count(session_factory, staff["super"].id, NotificationType.LOW_STOCK) == 0
    with session_factory() as db:
        assert db.get(Product, crossing).stock == 7


def test_duplicate_email_creates_no_notification(client, session_factory, staff, actor) -> None:
    _seed_customer(session_factory, email="taken@example.com")

    response = client.post(
        "/users",
        json={"name": "Someone Else", "email": "taken@example.com", "status": "active"},
        headers=actor,
    )

    assert response.status_code == 409
    assert _count(session_factory, staff["super"].id, NotificationType.ACCOUNT_CHANGE) == 0


# --- Notification endpoints -----------------------------------------------------------------------


def test_unread_count_matches_the_unread_list(client, session_factory, staff, actor, auth_header) -> None:
    customer = _seed_customer(session_factory)
    product = _seed_product(session_factory, stock=10, price="25000.00", name="Cabinet")
    _place_order(client, actor, user_id=customer, lines=[(product, 2)])
    headers = auth_header(staff["super"])

    count = client.get("/notifications/unread-count", headers=headers).json()["unread"]
    listed = client.get("/notifications?is_read=false", headers=headers).json()["total"]

    assert count == listed == 1


def test_mark_all_read_clears_the_unread_count(client, session_factory, staff, actor, auth_header) -> None:
    customer = _seed_customer(session_factory)
    product = _seed_product(session_factory, stock=10, price="25000.00", name="Cabinet")
    _place_order(client, actor, user_id=customer, lines=[(product, 2)])
    headers = auth_header(staff["super"])

    response = client.post("/notifications/read-all", headers=headers)

    assert response.status_code == 200
    assert response.json() == {"updated": 1}
    assert client.get("/notifications/unread-count", headers=headers).json()["unread"] == 0


def test_mark_all_read_only_changes_the_callers_notifications(client, session_factory, staff, actor, auth_header) -> None:
    customer = _seed_customer(session_factory)
    product = _seed_product(session_factory, stock=10, price="25000.00", name="Cabinet")
    _place_order(client, actor, user_id=customer, lines=[(product, 2)])

    client.post("/notifications/read-all", headers=auth_header(staff["super"]))

    assert client.get("/notifications/unread-count", headers=auth_header(staff["admin"])).json()["unread"] == 1


def test_type_filter_returns_only_that_type(client, session_factory, staff, actor, auth_header) -> None:
    customer = _seed_customer(session_factory)
    product = _seed_product(session_factory, stock=10, price="25000.00", name="Cabinet")
    _place_order(client, actor, user_id=customer, lines=[(product, 2)])
    headers = auth_header(staff["super"])

    large = client.get("/notifications?type=large_order", headers=headers).json()
    low = client.get("/notifications?type=low_stock", headers=headers).json()

    assert large["total"] == 1
    assert {item["type"] for item in large["items"]} == {"large_order"}
    assert low["total"] == 0


def test_unknown_type_filter_is_rejected(client, staff, auth_header) -> None:
    response = client.get("/notifications?type=unknown", headers=auth_header(staff["super"]))

    assert response.status_code == 422


def test_manual_notifications_keep_working_and_are_typed_general(client, session_factory, staff, actor, auth_header) -> None:
    response = client.post(
        "/notifications",
        json={"admin_id": staff["super"].id, "title": "Hello", "message": "Stock count is due"},
        headers=actor,
    )

    assert response.status_code == 201
    assert response.json()["type"] == "general"
    general = client.get("/notifications?type=general", headers=auth_header(staff["super"])).json()
    assert general["total"] == 1


def test_viewer_receives_no_event_notifications(client, session_factory, staff, actor, auth_header) -> None:
    customer = _seed_customer(session_factory)
    product = _seed_product(session_factory, stock=10, price="25000.00", name="Cabinet")
    _place_order(client, actor, user_id=customer, lines=[(product, 2)])

    viewer = client.get("/notifications", headers=auth_header(staff["viewer"])).json()

    assert viewer["total"] == 0
