from decimal import Decimal

import pytest
from sqlalchemy import select

from app.models import AdminRole, AppSetting, Notification, Product
from app.models.enums import NotificationType


@pytest.fixture
def super_headers(make_admin, auth_header):
    return auth_header(make_admin("super-settings@example.com", role=AdminRole.SUPER_ADMIN))


def _seed_product(session_factory, *, stock: int, price: str = "1.00", name: str = "Pen") -> int:
    with session_factory() as db:
        product = Product(name=name, description=None, price=Decimal(price), stock=stock, category="Office")
        db.add(product)
        db.commit()
        return product.id


def _seed_customer(client, headers) -> int:
    response = client.post(
        "/users",
        json={"name": "Grace", "email": "grace-settings@example.com", "status": "active"},
        headers=headers,
    )
    return response.json()["id"]


# ---------- Reading and saving ----------


def test_defaults_apply_until_a_setting_is_saved(client, super_headers) -> None:
    body = client.get("/settings", headers=super_headers).json()

    assert body == {"display_timezone": "Asia/Karachi", "default_currency": "PKR", "low_stock_threshold": 5}


def test_super_admin_can_save_settings_and_they_persist(client, super_headers) -> None:
    response = client.patch(
        "/settings",
        json={"display_timezone": "UTC", "low_stock_threshold": 12},
        headers=super_headers,
    )

    assert response.status_code == 200
    assert response.json() == {"display_timezone": "UTC", "default_currency": "PKR", "low_stock_threshold": 12}
    assert client.get("/settings", headers=super_headers).json()["low_stock_threshold"] == 12


def test_saving_a_setting_twice_keeps_a_single_row(client, super_headers, session_factory) -> None:
    client.patch("/settings", json={"low_stock_threshold": 7}, headers=super_headers)
    client.patch("/settings", json={"low_stock_threshold": 8}, headers=super_headers)

    with session_factory() as db:
        rows = db.scalars(select(AppSetting).where(AppSetting.key == "low_stock_threshold")).all()
    assert [row.value for row in rows] == ["8"]


def test_a_zero_threshold_is_accepted(client, super_headers) -> None:
    response = client.patch("/settings", json={"low_stock_threshold": 0}, headers=super_headers)

    assert response.status_code == 200
    assert response.json()["low_stock_threshold"] == 0


# ---------- Validation ----------


@pytest.mark.parametrize(
    "payload, field",
    [
        ({"display_timezone": "Europe/London"}, "display_timezone"),
        ({"display_timezone": None}, "display_timezone"),
        ({"default_currency": "USD"}, "default_currency"),
        ({"default_currency": None}, "default_currency"),
        ({"low_stock_threshold": -1}, "low_stock_threshold"),
        ({"low_stock_threshold": None}, "low_stock_threshold"),
    ],
)
def test_invalid_settings_are_rejected_with_the_field_named(client, super_headers, payload, field) -> None:
    response = client.patch("/settings", json=payload, headers=super_headers)

    assert response.status_code == 422
    assert field in {error["field"] for error in response.json()["errors"]}


def test_a_rejected_change_saves_nothing(client, super_headers) -> None:
    client.patch(
        "/settings",
        json={"low_stock_threshold": 9, "display_timezone": "Europe/London"},
        headers=super_headers,
    )

    assert client.get("/settings", headers=super_headers).json()["low_stock_threshold"] == 5


# ---------- Access ----------


def test_viewers_and_admins_cannot_read_or_change_settings(client, make_admin, auth_header) -> None:
    for role in (AdminRole.ADMIN, AdminRole.VIEWER):
        headers = auth_header(make_admin(f"{role.value}-settings@example.com", role=role))

        assert client.get("/settings", headers=headers).status_code == 403
        assert client.patch("/settings", json={"low_stock_threshold": 1}, headers=headers).status_code == 403


def test_settings_require_sign_in(client) -> None:
    assert client.get("/settings").status_code == 401


# ---------- Where the threshold is used ----------


def test_the_low_stock_filter_follows_the_saved_threshold(client, super_headers, session_factory) -> None:
    _seed_product(session_factory, stock=8, name="Stapler")

    assert client.get("/products?low_stock=true", headers=super_headers).json()["total"] == 0

    client.patch("/settings", json={"low_stock_threshold": 10}, headers=super_headers)

    assert client.get("/products?low_stock=true", headers=super_headers).json()["total"] == 1


def test_the_dashboard_low_stock_count_follows_the_saved_threshold(client, super_headers, session_factory) -> None:
    _seed_product(session_factory, stock=8, name="Clip")

    assert client.get("/dashboard/summary", headers=super_headers).json()["counts"]["low_stock_products"] == 0

    client.patch("/settings", json={"low_stock_threshold": 10}, headers=super_headers)

    assert client.get("/dashboard/summary", headers=super_headers).json()["counts"]["low_stock_products"] == 1


def test_the_low_stock_notification_rule_follows_the_saved_threshold(
    client, super_headers, session_factory
) -> None:
    client.patch("/settings", json={"low_stock_threshold": 10}, headers=super_headers)
    product = _seed_product(session_factory, stock=12, name="Folder")
    customer = _seed_customer(client, super_headers)

    # 12 -> 9 crosses the threshold of 10. At the default of 5 it would not have.
    response = client.post(
        "/orders",
        json={"user_id": customer, "items": [{"product_id": product, "quantity": 3}]},
        headers=super_headers,
    )

    assert response.status_code == 201, response.text
    with session_factory() as db:
        low_stock = db.scalars(
            select(Notification).where(Notification.type == NotificationType.LOW_STOCK.value)
        ).all()
    assert len(low_stock) == 1
