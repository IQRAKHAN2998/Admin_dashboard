"""Standard error responses.

Validation failures (422) return:
    {"detail": "Request validation failed", "errors": [{"field": "...", "message": "..."}]}

Every other error keeps the original shape: {"detail": "..."}.
"""
import pytest

from app.models import AdminRole

VALIDATION_DETAIL = "Request validation failed"


@pytest.fixture
def admin_headers(make_admin, auth_header):
    return auth_header(make_admin("ops@example.com", role=AdminRole.ADMIN))


@pytest.fixture
def viewer_headers(make_admin, auth_header):
    return auth_header(make_admin("viewer@example.com", role=AdminRole.VIEWER))


def _fields(body: dict) -> set[str]:
    return {error["field"] for error in body["errors"]}


# ---------- 422 validation errors ----------

def test_body_validation_errors_use_the_standard_shape(client, admin_headers) -> None:
    response = client.post("/users", json={"name": "Ada", "email": "not-an-email"}, headers=admin_headers)

    assert response.status_code == 422
    body = response.json()
    assert body["detail"] == VALIDATION_DETAIL
    assert _fields(body) == {"email"}
    assert isinstance(body["errors"][0]["message"], str)


def test_every_invalid_field_is_reported_at_once(client, admin_headers) -> None:
    response = client.post(
        "/users",
        json={"name": "", "email": "not-an-email", "phone": "call-me"},
        headers=admin_headers,
    )

    assert response.status_code == 422
    assert _fields(response.json()) == {"name", "email", "phone"}


def test_nested_fields_use_dotted_paths(client, admin_headers) -> None:
    response = client.post(
        "/orders",
        json={"user_id": 1, "items": [{"product_id": 1, "quantity": 0}]},
        headers=admin_headers,
    )

    assert response.status_code == 422
    assert "items.0.quantity" in _fields(response.json())


def test_query_parameter_errors_use_the_parameter_name(client, admin_headers) -> None:
    response = client.get("/users?page_size=0", headers=admin_headers)

    assert response.status_code == 422
    assert _fields(response.json()) == {"page_size"}


def test_password_policy_messages_have_no_pydantic_prefix(client) -> None:
    response = client.post(
        "/auth/register",
        json={"name": "Root", "email": "root@example.com", "password": "short1"},
    )

    assert response.status_code == 422
    error = response.json()["errors"][0]
    assert error["field"] == "password"
    assert error["message"] == "Password must be at least 8 characters"


def test_date_range_error_uses_the_standard_shape(client, admin_headers) -> None:
    response = client.get(
        "/orders?created_from=2026-02-01&created_to=2026-01-01",
        headers=admin_headers,
    )

    assert response.status_code == 422
    assert response.json() == {
        "detail": VALIDATION_DETAIL,
        "errors": [
            {"field": "created_to", "message": "created_to must be on or after created_from"},
        ],
    }


# ---------- Other errors keep the {"detail": "..."} shape ----------

def test_not_found_keeps_the_detail_string(client, admin_headers) -> None:
    response = client.get("/users/9999", headers=admin_headers)
    assert response.status_code == 404
    assert response.json() == {"detail": "User not found"}


def test_unauthenticated_keeps_the_detail_string_and_header(client) -> None:
    response = client.get("/users")
    assert response.status_code == 401
    assert response.json() == {"detail": "Not authenticated"}
    assert response.headers["WWW-Authenticate"] == "Bearer"


def test_forbidden_keeps_the_detail_string(client, viewer_headers) -> None:
    response = client.post(
        "/users",
        json={"name": "Ada", "email": "ada@example.com"},
        headers=viewer_headers,
    )
    assert response.status_code == 403
    assert response.json() == {"detail": "Insufficient permissions"}


def test_conflicts_keep_the_detail_string(client, admin_headers) -> None:
    client.post("/users", json={"name": "Ada", "email": "ada@example.com"}, headers=admin_headers)
    response = client.post("/users", json={"name": "Ada", "email": "ada@example.com"}, headers=admin_headers)

    assert response.status_code == 409
    assert response.json() == {"detail": "A user with this email already exists"}
