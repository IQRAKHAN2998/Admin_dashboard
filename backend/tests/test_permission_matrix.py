"""Permission and contract checks for the user, product, and order endpoints (Step 7).

Access rules under test:
- Reads: any signed-in admin, including viewers.
- Writes (create, update, status, payments): admins and super admins (WriteAdmin).
- Deletes: super admins only (SuperAdmin).
- Every endpoint needs a signed-in admin. Without one the response is 401.

These checks fill the gaps found in the Step 7 audit. The create, delete, and duplicate-product cases already
have their own tests in test_users.py, test_products.py, and test_orders.py, so they are not repeated here.
"""
from collections.abc import Callable
from typing import Any

import pytest

from app.models import AdminRole

NEW_USER = {"name": "Ada Buyer", "email": "ada-matrix@example.com"}
NEW_PRODUCT = {"name": "Mug", "price": "12.50", "stock": 5, "category": "kitchen"}
PAYMENT = {"amount": "1.00", "payment_method": "cash"}

BodyFor = Callable[[dict[str, int]], Any]


def _order_body(ids: dict[str, int]) -> dict[str, Any]:
    return {"user_id": ids["user"], "items": [{"product_id": ids["product"], "quantity": 1}]}


# Every write route, with a body. Path placeholders are filled from the seeded records.
WRITE_ROUTES: list[tuple[str, str, BodyFor]] = [
    ("POST", "/users", lambda ids: NEW_USER),
    ("PATCH", "/users/{user}", lambda ids: {"name": "Renamed Buyer"}),
    ("DELETE", "/users/{user}", lambda ids: None),
    ("POST", "/products", lambda ids: NEW_PRODUCT),
    ("PATCH", "/products/{product}", lambda ids: {"stock": 3}),
    ("DELETE", "/products/{product}", lambda ids: None),
    ("POST", "/orders", _order_body),
    ("PATCH", "/orders/{order}/status", lambda ids: {"status": "paid"}),
    ("POST", "/orders/{order}/transactions", lambda ids: PAYMENT),
]

# Writes a super admin may make. DELETE is excluded: it is checked separately below.
SUPER_ADMIN_WRITES: list[tuple[str, str, BodyFor, int]] = [
    ("POST", "/users", lambda ids: NEW_USER, 201),
    ("PATCH", "/users/{user}", lambda ids: {"name": "Renamed Buyer"}, 200),
    ("POST", "/products", lambda ids: NEW_PRODUCT, 201),
    ("PATCH", "/products/{product}", lambda ids: {"stock": 3}, 200),
    ("POST", "/orders", _order_body, 201),
    ("PATCH", "/orders/{order}/status", lambda ids: {"status": "paid"}, 200),
    ("POST", "/orders/{order}/transactions", lambda ids: PAYMENT, 201),
]


def _route_id(route: tuple) -> str:
    return f"{route[0]} {route[1]}"


@pytest.fixture
def admin_headers(make_admin, auth_header):
    return auth_header(make_admin("ops-matrix@example.com", role=AdminRole.ADMIN))


@pytest.fixture
def viewer_headers(make_admin, auth_header):
    return auth_header(make_admin("viewer-matrix@example.com", role=AdminRole.VIEWER))


@pytest.fixture
def super_headers(make_admin, auth_header):
    return auth_header(make_admin("root-matrix@example.com", role=AdminRole.SUPER_ADMIN))


@pytest.fixture
def seeded(client, admin_headers) -> dict[str, int]:
    """One customer, one product, and one pending order for that customer, created by an admin."""
    user = client.post("/users", json={"name": "Buyer", "email": "buyer-matrix@example.com"}, headers=admin_headers)
    product = client.post("/products", json=NEW_PRODUCT, headers=admin_headers)
    assert user.status_code == 201, user.text
    assert product.status_code == 201, product.text
    order = client.post(
        "/orders",
        json={"user_id": user.json()["id"], "items": [{"product_id": product.json()["id"], "quantity": 1}]},
        headers=admin_headers,
    )
    assert order.status_code == 201, order.text
    return {"user": user.json()["id"], "product": product.json()["id"], "order": order.json()["id"]}


def _send(client, method: str, path: str, body_for: BodyFor, ids: dict[str, int], headers=None):
    return client.request(method, path.format(**ids), json=body_for(ids), headers=headers)


# ---------- Write permissions ----------


@pytest.mark.parametrize(("method", "path", "body_for"), WRITE_ROUTES, ids=[_route_id(r) for r in WRITE_ROUTES])
def test_viewer_is_denied_every_write_route(client, viewer_headers, seeded, method, path, body_for) -> None:
    response = _send(client, method, path, body_for, seeded, viewer_headers)

    assert response.status_code == 403
    assert response.json() == {"detail": "Insufficient permissions"}


@pytest.mark.parametrize(("method", "path", "body_for"), WRITE_ROUTES, ids=[_route_id(r) for r in WRITE_ROUTES])
def test_every_write_route_requires_sign_in(client, seeded, method, path, body_for) -> None:
    response = _send(client, method, path, body_for, seeded)

    assert response.status_code == 401
    assert response.json() == {"detail": "Not authenticated"}
    assert response.headers["WWW-Authenticate"] == "Bearer"


@pytest.mark.parametrize(
    ("method", "path", "body_for", "expected"),
    SUPER_ADMIN_WRITES,
    ids=[_route_id(r) for r in SUPER_ADMIN_WRITES],
)
def test_super_admin_can_make_every_non_delete_write(
    client, super_headers, seeded, method, path, body_for, expected
) -> None:
    response = _send(client, method, path, body_for, seeded, super_headers)

    assert response.status_code == expected, response.text


def test_super_admin_can_delete_a_customer_without_orders(client, super_headers) -> None:
    user = client.post("/users", json=NEW_USER, headers=super_headers).json()

    response = client.delete(f"/users/{user['id']}", headers=super_headers)

    assert response.status_code == 204
    assert client.get(f"/users/{user['id']}", headers=super_headers).status_code == 404


def test_super_admin_delete_of_an_unknown_product_returns_404(client, super_headers) -> None:
    response = client.delete("/products/9999", headers=super_headers)

    assert response.status_code == 404
    assert response.json() == {"detail": "Product not found"}


# ---------- Reads: single records and list endpoints ----------


def test_viewer_can_read_a_single_customer(client, viewer_headers, seeded) -> None:
    response = client.get(f"/users/{seeded['user']}", headers=viewer_headers)

    assert response.status_code == 200
    body = response.json()
    assert body["id"] == seeded["user"]
    assert {"id", "name", "email", "phone", "status", "created_at"} <= set(body)


def test_unknown_customer_returns_404_with_message(client, admin_headers) -> None:
    response = client.get("/users/9999", headers=admin_headers)

    assert response.status_code == 404
    assert response.json() == {"detail": "User not found"}


def test_viewer_can_read_the_product_list_and_a_single_product(client, viewer_headers, seeded) -> None:
    listing = client.get("/products", headers=viewer_headers)
    single = client.get(f"/products/{seeded['product']}", headers=viewer_headers)

    assert listing.status_code == 200
    assert listing.json()["total"] == 1
    assert single.status_code == 200
    body = single.json()
    assert body["id"] == seeded["product"]
    assert body["price"] == "12.50"
    assert {"id", "name", "description", "price", "stock", "category", "created_at"} <= set(body)


def test_unknown_product_returns_404_with_message(client, admin_headers) -> None:
    response = client.get("/products/9999", headers=admin_headers)

    assert response.status_code == 404
    assert response.json() == {"detail": "Product not found"}


def test_product_list_requires_sign_in(client) -> None:
    response = client.get("/products")

    assert response.status_code == 401
    assert response.json() == {"detail": "Not authenticated"}


def test_viewer_can_list_orders_and_read_one_order(client, viewer_headers, seeded) -> None:
    listing = client.get("/orders", headers=viewer_headers)
    single = client.get(f"/orders/{seeded['order']}", headers=viewer_headers)

    assert listing.status_code == 200
    assert listing.json()["total"] == 1
    assert single.status_code == 200


def test_order_response_has_the_documented_fields_and_read_values(client, viewer_headers, seeded) -> None:
    body = client.get(f"/orders/{seeded['order']}", headers=viewer_headers).json()

    assert {
        "id",
        "user_id",
        "total_amount",
        "status",
        "created_at",
        "items",
        "customer_name",
        "paid_amount",
        "balance_due",
        "allowed_transitions",
    } <= set(body)
    assert body["user_id"] == seeded["user"]
    assert body["total_amount"] == "12.50"
    assert body["paid_amount"] == "0.00"
    assert body["balance_due"] == "12.50"
    assert body["customer_name"] == "Buyer"
    # Sorted by value. A pending order may be paid or cancelled.
    assert body["allowed_transitions"] == ["cancelled", "paid"]


def test_unknown_order_returns_404_with_message(client, admin_headers) -> None:
    response = client.get("/orders/9999", headers=admin_headers)

    assert response.status_code == 404
    assert response.json() == {"detail": "Order not found"}


def test_viewer_can_read_an_order_payment_list(client, viewer_headers, seeded) -> None:
    response = client.get(f"/orders/{seeded['order']}/transactions", headers=viewer_headers)

    assert response.status_code == 200
    assert response.json() == []


def test_payment_list_for_an_unknown_order_returns_404(client, admin_headers) -> None:
    response = client.get("/orders/9999/transactions", headers=admin_headers)

    assert response.status_code == 404
    assert response.json() == {"detail": "Order not found"}


# ---------- Conflicts and validation on update routes ----------


def test_customer_email_cannot_be_changed_to_one_in_use(client, admin_headers, seeded) -> None:
    client.post("/users", json={"name": "Other", "email": "other-matrix@example.com"}, headers=admin_headers)

    response = client.patch(
        f"/users/{seeded['user']}",
        json={"email": "other-matrix@example.com"},
        headers=admin_headers,
    )

    assert response.status_code == 409
    assert response.json() == {"detail": "A user with this email already exists"}


def test_updating_an_unknown_customer_returns_404(client, admin_headers) -> None:
    response = client.patch("/users/9999", json={"name": "Nobody"}, headers=admin_headers)

    assert response.status_code == 404
    assert response.json() == {"detail": "User not found"}


def test_product_price_must_stay_positive_on_update(client, admin_headers, seeded) -> None:
    response = client.patch(f"/products/{seeded['product']}", json={"price": "0"}, headers=admin_headers)

    assert response.status_code == 422
    assert "price" in {error["field"] for error in response.json()["errors"]}


def test_updating_an_unknown_product_returns_404(client, admin_headers) -> None:
    response = client.patch("/products/9999", json={"stock": 1}, headers=admin_headers)

    assert response.status_code == 404
    assert response.json() == {"detail": "Product not found"}


def test_status_update_for_an_unknown_order_returns_404(client, admin_headers) -> None:
    response = client.patch("/orders/9999/status", json={"status": "paid"}, headers=admin_headers)

    assert response.status_code == 404
    assert response.json() == {"detail": "Order not found"}


def test_status_update_rejects_an_unknown_status_value(client, admin_headers, seeded) -> None:
    response = client.patch(
        f"/orders/{seeded['order']}/status",
        json={"status": "teleported"},
        headers=admin_headers,
    )

    assert response.status_code == 422
    assert "status" in {error["field"] for error in response.json()["errors"]}


def test_payment_on_an_unknown_order_returns_404(client, admin_headers) -> None:
    response = client.post("/orders/9999/transactions", json=PAYMENT, headers=admin_headers)

    assert response.status_code == 404
    assert response.json() == {"detail": "Order not found"}
