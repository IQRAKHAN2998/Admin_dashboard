from datetime import UTC, datetime, timedelta

import pytest

from app.models import AdminRole

NEW_USER = {"name": "Ada Buyer", "email": "Ada@Example.com", "phone": "+92 300 1234567"}


@pytest.fixture
def admin_headers(make_admin, auth_header):
    return auth_header(make_admin("ops@example.com", role=AdminRole.ADMIN))


@pytest.fixture
def viewer_headers(make_admin, auth_header):
    return auth_header(make_admin("viewer@example.com", role=AdminRole.VIEWER))


@pytest.fixture
def super_headers(make_admin, auth_header):
    return auth_header(make_admin("root@example.com", role=AdminRole.SUPER_ADMIN))


def _create_product(client, headers, price="12.50", stock=10):
    response = client.post(
        "/products",
        json={"name": "Mug", "price": price, "stock": stock, "category": "kitchen"},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def _create_order(client, headers, user_id, product_id, quantity=1):
    response = client.post(
        "/orders",
        json={"user_id": user_id, "items": [{"product_id": product_id, "quantity": quantity}]},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_admin_creates_user_with_normalized_email(client, admin_headers) -> None:
    response = client.post("/users", json=NEW_USER, headers=admin_headers)

    assert response.status_code == 201
    body = response.json()
    assert body["email"] == "ada@example.com"
    assert body["status"] == "active"


def test_duplicate_email_returns_409(client, admin_headers) -> None:
    client.post("/users", json=NEW_USER, headers=admin_headers)
    response = client.post("/users", json={**NEW_USER, "email": "ADA@example.com"}, headers=admin_headers)
    assert response.status_code == 409


def test_viewer_can_read_but_not_write(client, viewer_headers) -> None:
    assert client.get("/users", headers=viewer_headers).status_code == 200
    assert client.post("/users", json=NEW_USER, headers=viewer_headers).status_code == 403


def test_unauthenticated_request_is_rejected(client) -> None:
    assert client.get("/users").status_code == 401


def test_list_supports_search_status_and_pagination(client, admin_headers) -> None:
    client.post("/users", json={"name": "Ada", "email": "ada@example.com"}, headers=admin_headers)
    client.post("/users", json={"name": "Bilal", "email": "bilal@example.com"}, headers=admin_headers)
    client.post(
        "/users",
        json={"name": "Carl", "email": "carl@example.com", "status": "blocked"},
        headers=admin_headers,
    )

    page = client.get("/users?page_size=2", headers=admin_headers).json()
    assert page["total"] == 3
    assert len(page["items"]) == 2
    assert page["page"] == 1 and page["page_size"] == 2

    blocked = client.get("/users?status=blocked", headers=admin_headers).json()
    assert blocked["total"] == 1
    assert blocked["items"][0]["email"] == "carl@example.com"

    found = client.get("/users?search=bilal", headers=admin_headers).json()
    assert found["total"] == 1


def test_partial_update_changes_only_sent_fields(client, admin_headers) -> None:
    user = client.post("/users", json=NEW_USER, headers=admin_headers).json()

    response = client.patch(f"/users/{user['id']}", json={"phone": None}, headers=admin_headers)

    assert response.status_code == 200
    assert response.json()["phone"] is None
    assert response.json()["name"] == "Ada Buyer"


def test_null_name_is_rejected(client, admin_headers) -> None:
    user = client.post("/users", json=NEW_USER, headers=admin_headers).json()
    response = client.patch(f"/users/{user['id']}", json={"name": None}, headers=admin_headers)
    assert response.status_code == 422


def test_invalid_phone_is_rejected(client, admin_headers) -> None:
    response = client.post("/users", json={**NEW_USER, "phone": "call-me"}, headers=admin_headers)
    assert response.status_code == 422


def test_delete_requires_super_admin(client, admin_headers, super_headers) -> None:
    user = client.post("/users", json=NEW_USER, headers=admin_headers).json()

    assert client.delete(f"/users/{user['id']}", headers=admin_headers).status_code == 403
    assert client.delete(f"/users/{user['id']}", headers=super_headers).status_code == 204
    assert client.get(f"/users/{user['id']}", headers=admin_headers).status_code == 404


def test_user_with_orders_cannot_be_deleted(client, admin_headers, super_headers) -> None:
    user = client.post("/users", json=NEW_USER, headers=admin_headers).json()
    product = _create_product(client, admin_headers)
    _create_order(client, admin_headers, user["id"], product["id"])

    response = client.delete(f"/users/{user['id']}", headers=super_headers)
    assert response.status_code == 409


def test_customer_order_history_is_paginated(client, admin_headers) -> None:
    user = client.post("/users", json=NEW_USER, headers=admin_headers).json()
    product = _create_product(client, admin_headers, stock=10)
    for _ in range(3):
        _create_order(client, admin_headers, user["id"], product["id"])

    page = client.get(f"/users/{user['id']}/orders?page_size=2", headers=admin_headers).json()
    assert page["total"] == 3
    assert len(page["items"]) == 2
    assert {order["user_id"] for order in page["items"]} == {user["id"]}
    assert page["items"][0]["items"][0]["product_id"] == product["id"]


def test_order_history_only_includes_that_customer(client, admin_headers) -> None:
    ada = client.post("/users", json=NEW_USER, headers=admin_headers).json()
    bilal = client.post("/users", json={"name": "Bilal", "email": "bilal@example.com"}, headers=admin_headers).json()
    product = _create_product(client, admin_headers, stock=10)
    _create_order(client, admin_headers, bilal["id"], product["id"])

    history = client.get(f"/users/{ada['id']}/orders", headers=admin_headers).json()
    assert history["total"] == 0


def test_order_history_date_filters_are_inclusive_utc_days(client, admin_headers) -> None:
    user = client.post("/users", json=NEW_USER, headers=admin_headers).json()
    product = _create_product(client, admin_headers, stock=10)
    _create_order(client, admin_headers, user["id"], product["id"])

    today = datetime.now(UTC).date()
    tomorrow = (today + timedelta(days=1)).isoformat()
    yesterday = (today - timedelta(days=1)).isoformat()
    url = f"/users/{user['id']}/orders"

    assert client.get(f"{url}?created_from={tomorrow}", headers=admin_headers).json()["total"] == 0
    assert client.get(f"{url}?created_to={yesterday}", headers=admin_headers).json()["total"] == 0
    assert client.get(f"{url}?created_from={yesterday}", headers=admin_headers).json()["total"] == 1
    same_day = f"created_from={today.isoformat()}&created_to={today.isoformat()}"
    assert client.get(f"{url}?{same_day}", headers=admin_headers).json()["total"] == 1


def test_order_history_rejects_an_inverted_date_range(client, admin_headers) -> None:
    user = client.post("/users", json=NEW_USER, headers=admin_headers).json()
    response = client.get(
        f"/users/{user['id']}/orders?created_from=2026-02-01&created_to=2026-01-01",
        headers=admin_headers,
    )
    assert response.status_code == 422
    assert response.json()["errors"][0]["field"] == "created_to"


def test_order_history_for_missing_user_returns_404(client, admin_headers) -> None:
    response = client.get("/users/9999/orders", headers=admin_headers)
    assert response.status_code == 404
    assert response.json() == {"detail": "User not found"}


def test_order_history_is_readable_by_viewers_and_needs_authentication(client, admin_headers, viewer_headers) -> None:
    user = client.post("/users", json=NEW_USER, headers=admin_headers).json()
    assert client.get(f"/users/{user['id']}/orders", headers=viewer_headers).status_code == 200
    assert client.get(f"/users/{user['id']}/orders").status_code == 401
