from datetime import UTC, datetime, timedelta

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


def _user(client, headers, email="buyer@example.com", status="active"):
    response = client.post(
        "/users",
        json={"name": "Buyer", "email": email, "status": status},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def _order(client, headers, user_id, items):
    return client.post("/orders", json={"user_id": user_id, "items": items}, headers=headers)


def _stock(client, headers, product_id):
    return client.get(f"/products/{product_id}", headers=headers).json()["stock"]


def test_order_totals_are_computed_server_side_and_stock_reserved(client, admin_headers) -> None:
    product = _product(client, admin_headers, price="12.50", stock=10)
    user = _user(client, admin_headers)

    response = _order(client, admin_headers, user["id"], [{"product_id": product["id"], "quantity": 3}])

    assert response.status_code == 201
    body = response.json()
    assert body["total_amount"] == "37.50"
    assert body["status"] == "pending"
    assert body["items"][0]["unit_price"] == "12.50"
    assert body["items"][0]["subtotal"] == "37.50"
    assert _stock(client, admin_headers, product["id"]) == 7


def test_existing_order_keeps_price_after_product_price_change(client, admin_headers) -> None:
    product = _product(client, admin_headers, price="12.50")
    user = _user(client, admin_headers)
    order = _order(client, admin_headers, user["id"], [{"product_id": product["id"], "quantity": 1}]).json()

    client.patch(f"/products/{product['id']}", json={"price": "99.00"}, headers=admin_headers)

    fetched = client.get(f"/orders/{order['id']}", headers=admin_headers).json()
    assert fetched["items"][0]["unit_price"] == "12.50"
    assert fetched["total_amount"] == "12.50"


def test_insufficient_stock_rejects_whole_order_and_changes_nothing(client, admin_headers) -> None:
    plenty = _product(client, admin_headers, name="Plenty", stock=10)
    scarce = _product(client, admin_headers, name="Scarce", stock=1)
    user = _user(client, admin_headers)

    response = _order(
        client,
        admin_headers,
        user["id"],
        [
            {"product_id": plenty["id"], "quantity": 2},
            {"product_id": scarce["id"], "quantity": 5},
        ],
    )

    assert response.status_code == 409
    assert _stock(client, admin_headers, plenty["id"]) == 10
    assert _stock(client, admin_headers, scarce["id"]) == 1
    assert client.get("/orders", headers=admin_headers).json()["total"] == 0


def test_unknown_product_returns_404(client, admin_headers) -> None:
    user = _user(client, admin_headers)
    response = _order(client, admin_headers, user["id"], [{"product_id": 9999, "quantity": 1}])
    assert response.status_code == 404


def test_inactive_user_cannot_order(client, admin_headers) -> None:
    product = _product(client, admin_headers)
    user = _user(client, admin_headers, status="blocked")
    response = _order(client, admin_headers, user["id"], [{"product_id": product["id"], "quantity": 1}])
    assert response.status_code == 409


def test_duplicate_products_in_one_order_are_rejected(client, admin_headers) -> None:
    product = _product(client, admin_headers)
    user = _user(client, admin_headers)
    response = _order(
        client,
        admin_headers,
        user["id"],
        [
            {"product_id": product["id"], "quantity": 1},
            {"product_id": product["id"], "quantity": 2},
        ],
    )
    assert response.status_code == 422


def test_viewer_cannot_create_orders(client, admin_headers, viewer_headers) -> None:
    product = _product(client, admin_headers)
    user = _user(client, admin_headers)
    response = _order(client, viewer_headers, user["id"], [{"product_id": product["id"], "quantity": 1}])
    assert response.status_code == 403


def test_status_transitions_follow_the_allowed_path(client, admin_headers) -> None:
    product = _product(client, admin_headers)
    user = _user(client, admin_headers)
    order = _order(client, admin_headers, user["id"], [{"product_id": product["id"], "quantity": 1}]).json()
    url = f"/orders/{order['id']}/status"

    assert client.patch(url, json={"status": "shipped"}, headers=admin_headers).status_code == 409
    assert client.patch(url, json={"status": "paid"}, headers=admin_headers).json()["status"] == "paid"
    assert client.patch(url, json={"status": "cancelled"}, headers=admin_headers).status_code == 409
    assert client.patch(url, json={"status": "shipped"}, headers=admin_headers).status_code == 200
    assert client.patch(url, json={"status": "delivered"}, headers=admin_headers).status_code == 200
    assert client.patch(url, json={"status": "paid"}, headers=admin_headers).status_code == 409


def test_cancelling_a_pending_order_restores_stock(client, admin_headers) -> None:
    product = _product(client, admin_headers, stock=10)
    user = _user(client, admin_headers)
    order = _order(client, admin_headers, user["id"], [{"product_id": product["id"], "quantity": 4}]).json()
    assert _stock(client, admin_headers, product["id"]) == 6

    response = client.patch(f"/orders/{order['id']}/status", json={"status": "cancelled"}, headers=admin_headers)

    assert response.status_code == 200
    assert _stock(client, admin_headers, product["id"]) == 10


def test_payments_cannot_exceed_the_order_total(client, admin_headers) -> None:
    product = _product(client, admin_headers, price="12.50", stock=10)
    user = _user(client, admin_headers)
    order = _order(client, admin_headers, user["id"], [{"product_id": product["id"], "quantity": 3}]).json()
    url = f"/orders/{order['id']}/transactions"

    first = client.post(url, json={"amount": "30.00", "payment_method": "card", "status": "succeeded"}, headers=admin_headers)
    assert first.status_code == 201

    too_much = client.post(url, json={"amount": "10.00", "payment_method": "cash"}, headers=admin_headers)
    assert too_much.status_code == 409

    exact_rest = client.post(url, json={"amount": "7.50", "payment_method": "cash"}, headers=admin_headers)
    assert exact_rest.status_code == 201

    listed = client.get(url, headers=admin_headers).json()
    assert len(listed) == 2


def test_failed_payment_does_not_use_up_the_balance(client, admin_headers) -> None:
    product = _product(client, admin_headers, price="10.00", stock=10)
    user = _user(client, admin_headers)
    order = _order(client, admin_headers, user["id"], [{"product_id": product["id"], "quantity": 1}]).json()
    url = f"/orders/{order['id']}/transactions"

    client.post(url, json={"amount": "10.00", "payment_method": "card", "status": "failed"}, headers=admin_headers)
    retry = client.post(url, json={"amount": "10.00", "payment_method": "card", "status": "succeeded"}, headers=admin_headers)
    assert retry.status_code == 201


def test_payments_are_blocked_on_cancelled_orders(client, admin_headers) -> None:
    product = _product(client, admin_headers)
    user = _user(client, admin_headers)
    order = _order(client, admin_headers, user["id"], [{"product_id": product["id"], "quantity": 1}]).json()
    client.patch(f"/orders/{order['id']}/status", json={"status": "cancelled"}, headers=admin_headers)

    response = client.post(
        f"/orders/{order['id']}/transactions",
        json={"amount": "12.50", "payment_method": "card"},
        headers=admin_headers,
    )
    assert response.status_code == 409


def test_refunds_cannot_be_recorded_yet(client, admin_headers) -> None:
    product = _product(client, admin_headers)
    user = _user(client, admin_headers)
    order = _order(client, admin_headers, user["id"], [{"product_id": product["id"], "quantity": 1}]).json()
    response = client.post(
        f"/orders/{order['id']}/transactions",
        json={"amount": "1.00", "payment_method": "card", "status": "refunded"},
        headers=admin_headers,
    )
    assert response.status_code == 422


def test_transaction_amount_must_be_positive(client, admin_headers) -> None:
    product = _product(client, admin_headers)
    user = _user(client, admin_headers)
    order = _order(client, admin_headers, user["id"], [{"product_id": product["id"], "quantity": 1}]).json()
    response = client.post(
        f"/orders/{order['id']}/transactions",
        json={"amount": "0", "payment_method": "card"},
        headers=admin_headers,
    )
    assert response.status_code == 422


def test_list_orders_filters_by_status(client, admin_headers) -> None:
    product = _product(client, admin_headers, stock=10)
    user = _user(client, admin_headers)
    first = _order(client, admin_headers, user["id"], [{"product_id": product["id"], "quantity": 1}]).json()
    _order(client, admin_headers, user["id"], [{"product_id": product["id"], "quantity": 1}])
    client.patch(f"/orders/{first['id']}/status", json={"status": "paid"}, headers=admin_headers)

    paid = client.get("/orders?status=paid", headers=admin_headers).json()
    assert paid["total"] == 1
    assert paid["items"][0]["id"] == first["id"]


def test_order_list_date_filters_are_inclusive_utc_days(client, admin_headers) -> None:
    product = _product(client, admin_headers, stock=10)
    user = _user(client, admin_headers)
    _order(client, admin_headers, user["id"], [{"product_id": product["id"], "quantity": 1}])

    today = datetime.now(UTC).date()
    tomorrow = (today + timedelta(days=1)).isoformat()
    yesterday = (today - timedelta(days=1)).isoformat()

    assert client.get(f"/orders?created_from={tomorrow}", headers=admin_headers).json()["total"] == 0
    assert client.get(f"/orders?created_to={yesterday}", headers=admin_headers).json()["total"] == 0
    same_day = f"created_from={today.isoformat()}&created_to={today.isoformat()}"
    assert client.get(f"/orders?{same_day}", headers=admin_headers).json()["total"] == 1


def test_order_list_rejects_an_inverted_date_range(client, admin_headers) -> None:
    response = client.get("/orders?created_from=2026-02-01&created_to=2026-01-01", headers=admin_headers)
    assert response.status_code == 422
    assert response.json()["errors"][0]["field"] == "created_to"


def test_order_list_accepts_the_latest_representable_date(client, admin_headers) -> None:
    response = client.get("/orders?created_to=9999-12-31", headers=admin_headers)
    assert response.status_code == 200
