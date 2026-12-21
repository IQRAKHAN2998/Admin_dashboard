import pytest

from app.models import AdminRole


@pytest.fixture
def super_headers(make_admin, auth_header):
    return auth_header(make_admin("super-me-tz@example.com", role=AdminRole.SUPER_ADMIN))


def test_me_includes_the_default_display_timezone(client, make_admin, auth_header) -> None:
    headers = auth_header(make_admin("viewer-me-tz@example.com", role=AdminRole.VIEWER))

    body = client.get("/auth/me", headers=headers).json()

    assert body["display_timezone"] == "Asia/Karachi"
    assert body["email"] == "viewer-me-tz@example.com"
    assert set(body) == {"id", "name", "email", "role", "is_active", "created_at", "display_timezone"}
    assert "hashed_password" not in body


def test_me_reflects_a_saved_timezone_for_every_role(client, make_admin, auth_header, super_headers) -> None:
    client.patch("/settings", json={"display_timezone": "UTC"}, headers=super_headers)

    for role in AdminRole:
        headers = auth_header(make_admin(f"{role.value}-me-saved-tz@example.com", role=role))
        assert client.get("/auth/me", headers=headers).json()["display_timezone"] == "UTC"


def test_patch_me_returns_the_display_timezone(client, make_admin, auth_header) -> None:
    headers = auth_header(make_admin("name-me-tz@example.com", role=AdminRole.ADMIN))

    response = client.patch("/auth/me", json={"name": "New Name"}, headers=headers)

    assert response.status_code == 200
    assert response.json()["name"] == "New Name"
    assert response.json()["display_timezone"] == "Asia/Karachi"


def test_the_admin_list_does_not_carry_the_display_timezone(client, super_headers) -> None:
    body = client.get("/admins", headers=super_headers).json()

    assert body["items"]
    assert all("display_timezone" not in item for item in body["items"])


def test_me_requires_sign_in(client) -> None:
    assert client.get("/auth/me").status_code == 401


def test_settings_remain_super_admin_only(client, make_admin, auth_header) -> None:
    headers = auth_header(make_admin("admin-me-tz@example.com", role=AdminRole.ADMIN))

    assert client.get("/settings", headers=headers).status_code == 403
