import pytest

from app.models import AdminRole

NEW_PRODUCT = {"name": "Mug", "price": "12.50", "stock": 5, "category": "kitchen"}


@pytest.fixture
def admin_headers(make_admin, auth_header):
    return auth_header(make_admin("ops@example.com", role=AdminRole.ADMIN))


@pytest.fixture
def viewer_headers(make_admin, auth_header):
    return auth_header(make_admin("viewer@example.com", role=AdminRole.VIEWER))


@pytest.fixture
def super_headers(make_admin, auth_header):
    return auth_header(make_admin("root@example.com", role=AdminRole.SUPER_ADMIN))


def test_admin_creates_product_with_exact_price(client, admin_headers) -> None:
    response = client.post("/products", json=NEW_PRODUCT, headers=admin_headers)

    assert response.status_code == 201
    body = response.json()
    assert body["price"] == "12.50"
    assert body["stock"] == 5


def test_invalid_prices_are_rejected(client, admin_headers) -> None:
    for bad_price in ["0", "-1.00", "1.005"]:
        response = client.post("/products", json={**NEW_PRODUCT, "price": bad_price}, headers=admin_headers)
        assert response.status_code == 422, bad_price


def test_negative_stock_is_rejected(client, admin_headers) -> None:
    response = client.post("/products", json={**NEW_PRODUCT, "stock": -1}, headers=admin_headers)
    assert response.status_code == 422


def test_viewer_cannot_create_products(client, viewer_headers) -> None:
    assert client.post("/products", json=NEW_PRODUCT, headers=viewer_headers).status_code == 403


def test_list_filters_by_category_and_paginates(client, admin_headers) -> None:
    client.post("/products", json=NEW_PRODUCT, headers=admin_headers)
    client.post("/products", json={**NEW_PRODUCT, "name": "Lamp", "category": "home"}, headers=admin_headers)
    client.post("/products", json={**NEW_PRODUCT, "name": "Kettle"}, headers=admin_headers)

    kitchen = client.get("/products?category=kitchen&page_size=1", headers=admin_headers).json()
    assert kitchen["total"] == 2
    assert len(kitchen["items"]) == 1

    search = client.get("/products?search=lamp", headers=admin_headers).json()
    assert search["total"] == 1


def test_stock_can_be_updated(client, admin_headers) -> None:
    product = client.post("/products", json=NEW_PRODUCT, headers=admin_headers).json()
    response = client.patch(f"/products/{product['id']}", json={"stock": 42}, headers=admin_headers)
    assert response.status_code == 200
    assert response.json()["stock"] == 42


def test_null_price_is_rejected_on_update(client, admin_headers) -> None:
    product = client.post("/products", json=NEW_PRODUCT, headers=admin_headers).json()
    response = client.patch(f"/products/{product['id']}", json={"price": None}, headers=admin_headers)
    assert response.status_code == 422


def test_delete_requires_super_admin(client, admin_headers, super_headers) -> None:
    product = client.post("/products", json=NEW_PRODUCT, headers=admin_headers).json()

    assert client.delete(f"/products/{product['id']}", headers=admin_headers).status_code == 403
    assert client.delete(f"/products/{product['id']}", headers=super_headers).status_code == 204


def test_product_with_order_history_cannot_be_deleted(client, admin_headers, super_headers) -> None:
    product = client.post("/products", json=NEW_PRODUCT, headers=admin_headers).json()
    user = client.post("/users", json={"name": "Buyer", "email": "buyer@example.com"}, headers=admin_headers).json()
    order = client.post(
        "/orders",
        json={"user_id": user["id"], "items": [{"product_id": product["id"], "quantity": 1}]},
        headers=admin_headers,
    )
    assert order.status_code == 201

    response = client.delete(f"/products/{product['id']}", headers=super_headers)
    assert response.status_code == 409


def test_low_stock_filter_includes_stock_at_or_below_five(client, admin_headers) -> None:
    for name, stock in [("Empty", 0), ("Almost", 5), ("Plenty", 6)]:
        client.post("/products", json={**NEW_PRODUCT, "name": name, "stock": stock}, headers=admin_headers)

    low = client.get("/products?low_stock=true", headers=admin_headers).json()
    assert low["total"] == 2
    assert {item["name"] for item in low["items"]} == {"Empty", "Almost"}

    everything = client.get("/products", headers=admin_headers).json()
    assert everything["total"] == 3


def test_categories_lists_each_category_once_in_order(client, admin_headers) -> None:
    client.post("/products", json={**NEW_PRODUCT, "category": "kitchen"}, headers=admin_headers)
    client.post("/products", json={**NEW_PRODUCT, "name": "Lamp", "category": "home"}, headers=admin_headers)
    client.post("/products", json={**NEW_PRODUCT, "name": "Kettle", "category": "kitchen"}, headers=admin_headers)

    response = client.get("/products/categories", headers=admin_headers)
    assert response.status_code == 200
    assert response.json() == ["home", "kitchen"]


def test_categories_is_empty_when_there_are_no_products(client, viewer_headers) -> None:
    response = client.get("/products/categories", headers=viewer_headers)
    assert response.status_code == 200
    assert response.json() == []


def test_categories_requires_authentication(client) -> None:
    assert client.get("/products/categories").status_code == 401


SALES_FIELDS = {"order_id", "order_date", "order_status", "customer_name", "quantity", "unit_price", "subtotal"}


def _order_for(client, headers, product_id: int, user_id: int, quantity: int) -> int:
    response = client.post(
        "/orders",
        json={"user_id": user_id, "items": [{"product_id": product_id, "quantity": quantity}]},
        headers=headers,
    )
    assert response.status_code == 201
    return response.json()["id"]


def test_sales_lists_order_lines_with_the_approved_fields(client, admin_headers) -> None:
    product = client.post("/products", json=NEW_PRODUCT, headers=admin_headers).json()
    buyer = client.post("/users", json={"name": "Buyer", "email": "buyer@example.com"}, headers=admin_headers).json()
    order_id = _order_for(client, admin_headers, product["id"], buyer["id"], 2)

    response = client.get(f"/products/{product['id']}/sales", headers=admin_headers)

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 1
    line = body["items"][0]
    assert set(line) == SALES_FIELDS
    assert line["order_id"] == order_id
    assert line["customer_name"] == "Buyer"
    assert line["order_status"] == "pending"
    assert line["quantity"] == 2
    assert line["unit_price"] == "12.50"
    assert line["subtotal"] == "25.00"
    assert line["order_date"]


def test_sales_are_newest_first_and_paginated(client, admin_headers) -> None:
    product = client.post("/products", json=NEW_PRODUCT, headers=admin_headers).json()
    buyer = client.post("/users", json={"name": "Buyer", "email": "buyer@example.com"}, headers=admin_headers).json()
    first = _order_for(client, admin_headers, product["id"], buyer["id"], 1)
    second = _order_for(client, admin_headers, product["id"], buyer["id"], 1)
    third = _order_for(client, admin_headers, product["id"], buyer["id"], 1)

    page_one = client.get(f"/products/{product['id']}/sales?page_size=2", headers=admin_headers).json()
    page_two = client.get(f"/products/{product['id']}/sales?page=2&page_size=2", headers=admin_headers).json()

    assert page_one["total"] == 3
    assert [line["order_id"] for line in page_one["items"]] == [third, second]
    assert [line["order_id"] for line in page_two["items"]] == [first]


def test_sales_is_empty_for_an_unsold_product(client, viewer_headers, admin_headers) -> None:
    product = client.post("/products", json=NEW_PRODUCT, headers=admin_headers).json()

    response = client.get(f"/products/{product['id']}/sales", headers=viewer_headers)

    assert response.status_code == 200
    assert response.json()["total"] == 0
    assert response.json()["items"] == []


def test_sales_for_an_unknown_product_returns_404(client, admin_headers) -> None:
    assert client.get("/products/9999/sales", headers=admin_headers).status_code == 404


def test_sales_requires_authentication(client, admin_headers) -> None:
    product = client.post("/products", json=NEW_PRODUCT, headers=admin_headers).json()
    assert client.get(f"/products/{product['id']}/sales").status_code == 401
