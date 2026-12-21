import pytest

from app.models import AdminRole


@pytest.fixture
def admin_headers(make_admin, auth_header):
    return auth_header(make_admin("ops@example.com", role=AdminRole.ADMIN))


@pytest.fixture
def viewer_headers(make_admin, auth_header):
    return auth_header(make_admin("viewer@example.com", role=AdminRole.VIEWER))


def _product(client, headers, *, name="Mug", price="12.50", stock=10):
    response = client.post(
        "/products",
        json={"name": name, "price": price, "stock": stock, "category": "kitchen"},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def _user(client, headers, email="buyer@example.com", name="Buyer"):
    response = client.post(
        "/users",
        json={"name": name, "email": email, "status": "active"},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def _order(client, headers, user_id, items):
    response = client.post("/orders", json={"user_id": user_id, "items": items}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def _stock(client, headers, product_id):
    return client.get(f"/products/{product_id}", headers=headers).json()["stock"]


# --- Preview ---------------------------------------------------------------

def test_preview_total_matches_the_order_created_from_it(client, admin_headers) -> None:
    product = _product(client, admin_headers, price="12.50", stock=10)
    user = _user(client, admin_headers)
    items = [{"product_id": product["id"], "quantity": 3}]

    preview = client.post("/orders/preview", json={"items": items}, headers=admin_headers)
    assert preview.status_code == 200
    body = preview.json()
    assert body["total_amount"] == "37.50"
    assert body["can_place"] is True
    assert body["stock_warnings"] == []
    assert body["lines"][0]["subtotal"] == "37.50"

    order = _order(client, admin_headers, user["id"], items)
    assert order["total_amount"] == body["total_amount"]


def test_preview_reserves_no_stock_and_creates_no_order(client, admin_headers) -> None:
    product = _product(client, admin_headers, stock=10)

    client.post("/orders/preview", json={"items": [{"product_id": product["id"], "quantity": 4}]}, headers=admin_headers)

    assert _stock(client, admin_headers, product["id"]) == 10
    assert client.get("/orders", headers=admin_headers).json()["total"] == 0


def test_preview_warns_about_insufficient_stock_without_reserving(client, admin_headers) -> None:
    product = _product(client, admin_headers, name="Scarce", stock=2)

    response = client.post(
        "/orders/preview",
        json={"items": [{"product_id": product["id"], "quantity": 5}]},
        headers=admin_headers,
    )

    assert response.status_code == 200
    body = response.json()
    assert body["can_place"] is False
    assert body["lines"][0]["sufficient_stock"] is False
    assert body["lines"][0]["stock_available"] == 2
    assert len(body["stock_warnings"]) == 1
    assert "Scarce" in body["stock_warnings"][0]
    assert _stock(client, admin_headers, product["id"]) == 2


def test_preview_unknown_product_returns_404(client, admin_headers) -> None:
    response = client.post(
        "/orders/preview",
        json={"items": [{"product_id": 9999, "quantity": 1}]},
        headers=admin_headers,
    )
    assert response.status_code == 404


def test_preview_rejects_duplicate_products(client, admin_headers) -> None:
    product = _product(client, admin_headers)
    response = client.post(
        "/orders/preview",
        json={
            "items": [
                {"product_id": product["id"], "quantity": 1},
                {"product_id": product["id"], "quantity": 2},
            ]
        },
        headers=admin_headers,
    )
    assert response.status_code == 422


def test_viewer_cannot_preview_orders(client, admin_headers, viewer_headers) -> None:
    product = _product(client, admin_headers)
    response = client.post(
        "/orders/preview",
        json={"items": [{"product_id": product["id"], "quantity": 1}]},
        headers=viewer_headers,
    )
    assert response.status_code == 403


# --- Order read fields -----------------------------------------------------

def test_order_exposes_customer_name_and_allowed_transitions(client, admin_headers) -> None:
    product = _product(client, admin_headers)
    user = _user(client, admin_headers, name="Ayesha")
    order = _order(client, admin_headers, user["id"], [{"product_id": product["id"], "quantity": 1}])

    assert order["customer_name"] == "Ayesha"
    assert order["allowed_transitions"] == ["cancelled", "paid"]

    url = f"/orders/{order['id']}/status"
    paid_order = client.patch(url, json={"status": "paid"}, headers=admin_headers).json()
    assert paid_order["allowed_transitions"] == ["shipped"]


def test_pending_payment_does_not_reduce_balance_due(client, admin_headers) -> None:
    product = _product(client, admin_headers, price="12.50", stock=10)
    user = _user(client, admin_headers)
    order = _order(client, admin_headers, user["id"], [{"product_id": product["id"], "quantity": 2}])
    url = f"/orders/{order['id']}/transactions"

    client.post(url, json={"amount": "10.00", "payment_method": "card"}, headers=admin_headers)

    fetched = client.get(f"/orders/{order['id']}", headers=admin_headers).json()
    assert fetched["paid_amount"] == "0.00"
    assert fetched["balance_due"] == "25.00"


def test_succeeded_payment_reduces_balance_due(client, admin_headers) -> None:
    product = _product(client, admin_headers, price="12.50", stock=10)
    user = _user(client, admin_headers)
    order = _order(client, admin_headers, user["id"], [{"product_id": product["id"], "quantity": 2}])
    url = f"/orders/{order['id']}/transactions"

    client.post(url, json={"amount": "10.00", "payment_method": "card", "status": "succeeded"}, headers=admin_headers)

    fetched = client.get(f"/orders/{order['id']}", headers=admin_headers).json()
    assert fetched["paid_amount"] == "10.00"
    assert fetched["balance_due"] == "15.00"


def test_failed_payment_does_not_reduce_balance_due(client, admin_headers) -> None:
    product = _product(client, admin_headers, price="12.50", stock=10)
    user = _user(client, admin_headers)
    order = _order(client, admin_headers, user["id"], [{"product_id": product["id"], "quantity": 1}])

    client.post(
        f"/orders/{order['id']}/transactions",
        json={"amount": "12.50", "payment_method": "card", "status": "failed"},
        headers=admin_headers,
    )

    fetched = client.get(f"/orders/{order['id']}", headers=admin_headers).json()
    assert fetched["paid_amount"] == "0.00"
    assert fetched["balance_due"] == "12.50"


def test_list_includes_balance_and_customer_fields(client, admin_headers) -> None:
    product = _product(client, admin_headers, price="12.50", stock=10)
    user = _user(client, admin_headers, name="Bilal")
    order = _order(client, admin_headers, user["id"], [{"product_id": product["id"], "quantity": 1}])
    client.post(
        f"/orders/{order['id']}/transactions",
        json={"amount": "5.00", "payment_method": "cash", "status": "succeeded"},
        headers=admin_headers,
    )

    listed = client.get("/orders", headers=admin_headers).json()["items"][0]
    assert listed["customer_name"] == "Bilal"
    assert listed["paid_amount"] == "5.00"
    assert listed["balance_due"] == "7.50"
