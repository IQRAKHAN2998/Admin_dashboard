"""Password change invalidates other sessions (Step 15).

Browser sessions: the session that changes the password keeps working (its cookie is reissued), and every
other browser session is rejected. Bearer-token API clients are signed out and must sign in again.
The 204 response is unchanged.
"""
import pytest

from app.core.security import create_access_token
from app.models import Admin, AdminRole

PASSWORD = "Correct-horse-1"
NEW_PASSWORD = "Fresh-horse-2"


@pytest.fixture(autouse=True)
def plain_http_cookies(monkeypatch: pytest.MonkeyPatch) -> None:
    # TestClient uses plain HTTP, where a Secure cookie would never be sent back.
    monkeypatch.setattr("app.api.auth._cookies_are_secure", lambda: False)


def _browser_login(client, email: str):
    client.get("/auth/csrf")
    return client.post(
        "/auth/login",
        json={"email": email, "password": PASSWORD},
        headers={"X-CSRF-Token": client.cookies.get("csrf_token") or ""},
    )


def _bearer_login(client, email: str, password: str = PASSWORD):
    return client.post("/auth/token", json={"email": email, "password": password})


def _browser_change_password(client, current: str, new: str):
    return client.post(
        "/auth/change-password",
        json={"current_password": current, "new_password": new},
        headers={"X-CSRF-Token": client.cookies.get("csrf_token") or ""},
    )


def _bearer_change_password(client, token: str, current: str, new: str):
    return client.post(
        "/auth/change-password",
        json={"current_password": current, "new_password": new},
        headers={"Authorization": f"Bearer {token}"},
    )


def _stored_version(session_factory, admin: Admin) -> int:
    with session_factory() as db:
        return db.get(Admin, admin.id).token_version


# ---------- Browser sessions ----------


def test_password_change_returns_204_and_keeps_the_calling_browser_session(client, make_admin) -> None:
    make_admin("browser@example.com", role=AdminRole.ADMIN)
    assert _browser_login(client, "browser@example.com").status_code == 200

    response = _browser_change_password(client, PASSWORD, NEW_PASSWORD)

    assert response.status_code == 204
    # The reissued cookie replaces the old one in the same browser.
    assert any(value.startswith("access_token=") for value in response.headers.get_list("set-cookie"))
    assert client.get("/auth/me").status_code == 200


def test_other_browser_sessions_are_rejected_after_a_password_change(client, make_admin) -> None:
    admin = make_admin("other-browser@example.com", role=AdminRole.ADMIN)
    # A token issued before the change, as another browser would still hold it.
    other_session = create_access_token(subject=str(admin.id), role=admin.role, token_version=admin.token_version)
    assert _browser_login(client, "other-browser@example.com").status_code == 200
    assert _browser_change_password(client, PASSWORD, NEW_PASSWORD).status_code == 204

    client.cookies.set("access_token", other_session)

    response = client.get("/auth/me")
    assert response.status_code == 401
    assert response.json() == {"detail": "Invalid or expired token"}


# ---------- Bearer-token API clients ----------


def test_bearer_token_is_rejected_after_a_password_change(client, make_admin) -> None:
    make_admin("api-old@example.com", role=AdminRole.ADMIN)
    token = _bearer_login(client, "api-old@example.com").json()["access_token"]

    response = _bearer_change_password(client, token, PASSWORD, NEW_PASSWORD)

    assert response.status_code == 204
    # The change sets no cookie for a bearer request: the API client keeps no new credential.
    assert "set-cookie" not in response.headers
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_bearer_client_must_sign_in_again_with_the_new_password(client, make_admin) -> None:
    make_admin("api-again@example.com", role=AdminRole.ADMIN)
    token = _bearer_login(client, "api-again@example.com").json()["access_token"]
    _bearer_change_password(client, token, PASSWORD, NEW_PASSWORD)

    old_password = _bearer_login(client, "api-again@example.com", PASSWORD)
    new_password = _bearer_login(client, "api-again@example.com", NEW_PASSWORD)

    assert old_password.status_code == 401
    assert new_password.status_code == 200
    fresh = new_password.json()["access_token"]
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {fresh}"}).status_code == 200


# ---------- Failed changes and version counting ----------


def test_a_wrong_current_password_leaves_every_session_valid(client, make_admin) -> None:
    make_admin("wrong-current@example.com", role=AdminRole.ADMIN)
    token = _bearer_login(client, "wrong-current@example.com").json()["access_token"]

    response = _bearer_change_password(client, token, "Not-the-password-1", NEW_PASSWORD)

    assert response.status_code == 400
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 200


def test_each_successful_password_change_bumps_the_token_version(client, make_admin, session_factory) -> None:
    admin = make_admin("version@example.com", role=AdminRole.ADMIN)
    token = _bearer_login(client, "version@example.com").json()["access_token"]
    assert _stored_version(session_factory, admin) == 0

    _bearer_change_password(client, token, PASSWORD, NEW_PASSWORD)
    assert _stored_version(session_factory, admin) == 1

    fresh = _bearer_login(client, "version@example.com", NEW_PASSWORD).json()["access_token"]
    _bearer_change_password(client, fresh, NEW_PASSWORD, PASSWORD)
    assert _stored_version(session_factory, admin) == 2
