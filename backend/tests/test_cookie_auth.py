"""Cookie-based browser sessions: HttpOnly access cookie, CSRF on login and writes, and the Bearer token endpoint."""
from datetime import timedelta

import pytest

from app.core.security import create_access_token
from app.models import AdminRole

PASSWORD = "Correct-horse-1"
NEW_USER = {"name": "Cookie Buyer", "email": "buyer-cookie@example.com"}


@pytest.fixture(autouse=True)
def plain_http_cookies(monkeypatch: pytest.MonkeyPatch) -> None:
    # TestClient uses plain HTTP, where a Secure cookie would never be sent back.
    monkeypatch.setattr("app.api.auth._cookies_are_secure", lambda: False)


def _browser_login(client, email: str, csrf_header: str | None = None):
    """Sign in the way the browser does: fetch the CSRF cookie, then echo it in the header."""
    client.get("/auth/csrf")
    header = client.cookies.get("csrf_token") if csrf_header is None else csrf_header
    return client.post(
        "/auth/login",
        json={"email": email, "password": PASSWORD},
        headers={"X-CSRF-Token": header or ""},
    )


def _cookie_header(response, name: str) -> str:
    return next(value for value in response.headers.get_list("set-cookie") if value.startswith(f"{name}="))


# ---------- Login: no token in the body ----------

def test_login_sets_httponly_access_cookie_and_a_readable_csrf_cookie(client, make_admin) -> None:
    make_admin("cookie@example.com")
    response = _browser_login(client, "cookie@example.com")

    assert response.status_code == 200
    assert "access_token" not in response.json()
    assert response.json()["expires_in"] > 0

    access = _cookie_header(response, "access_token").lower()
    assert "httponly" in access
    assert "samesite=lax" in access

    csrf = _cookie_header(response, "csrf_token").lower()
    assert "httponly" not in csrf
    assert "samesite=lax" in csrf


def test_login_response_body_never_contains_a_token(client, make_admin) -> None:
    make_admin("no-token@example.com")
    body = _browser_login(client, "no-token@example.com").json()

    assert set(body) == {"expires_in"}


# ---------- Login CSRF ----------

def test_csrf_endpoint_issues_a_readable_cookie_and_keeps_an_existing_one(client) -> None:
    first = client.get("/auth/csrf")
    assert first.status_code == 204
    assert "httponly" not in _cookie_header(first, "csrf_token").lower()
    issued = client.cookies.get("csrf_token")
    assert issued

    second = client.get("/auth/csrf")
    assert second.status_code == 204
    assert client.cookies.get("csrf_token") == issued
    assert second.headers.get_list("set-cookie") == []


def test_login_without_a_csrf_cookie_is_rejected_before_checking_credentials(client, make_admin) -> None:
    make_admin("forged@example.com")

    # Simulates a forged cross-site request: no cookie, no matching header
    response = client.post("/auth/login", json={"email": "forged@example.com", "password": PASSWORD})

    assert response.status_code == 403
    assert response.json() == {"detail": "CSRF token missing or invalid"}
    assert "access_token" not in client.cookies


def test_login_with_a_wrong_csrf_header_is_rejected(client, make_admin) -> None:
    make_admin("wrong-header@example.com")
    response = _browser_login(client, "wrong-header@example.com", csrf_header="guessed-value")

    assert response.status_code == 403
    assert "access_token" not in client.cookies


def test_login_with_a_header_but_no_matching_cookie_is_rejected(client, make_admin) -> None:
    make_admin("header-only@example.com")
    response = client.post(
        "/auth/login",
        json={"email": "header-only@example.com", "password": PASSWORD},
        headers={"X-CSRF-Token": "attacker-chosen"},
    )
    assert response.status_code == 403


def test_csrf_token_is_rotated_on_login(client, make_admin) -> None:
    make_admin("rotate@example.com")
    client.get("/auth/csrf")
    before = client.cookies.get("csrf_token")

    _browser_login(client, "rotate@example.com")

    assert client.cookies.get("csrf_token") != before


# ---------- Bearer token endpoint (API clients) ----------

def test_token_endpoint_returns_a_token_and_sets_no_cookies(client, make_admin) -> None:
    make_admin("api-client@example.com")
    response = client.post("/auth/token", json={"email": "api-client@example.com", "password": PASSWORD})

    assert response.status_code == 200
    assert response.json()["access_token"]
    assert response.json()["token_type"] == "bearer"
    assert "set-cookie" not in response.headers


def test_bearer_token_works_for_writes_without_csrf(client, make_admin) -> None:
    make_admin("api-writer@example.com", role=AdminRole.ADMIN)
    token = client.post("/auth/token", json={"email": "api-writer@example.com", "password": PASSWORD}).json()[
        "access_token"
    ]

    response = client.post("/users", json=NEW_USER, headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 201


# ---------- Cookie sessions ----------

def test_cookie_session_authenticates_without_an_authorization_header(client, make_admin) -> None:
    make_admin("session@example.com")
    assert _browser_login(client, "session@example.com").status_code == 200

    response = client.get("/auth/me")

    assert response.status_code == 200
    assert response.json()["email"] == "session@example.com"


def test_cookie_writes_are_rejected_without_the_csrf_header(client, make_admin) -> None:
    make_admin("writer@example.com", role=AdminRole.ADMIN)
    _browser_login(client, "writer@example.com")

    response = client.post("/users", json=NEW_USER)

    assert response.status_code == 403
    assert response.json() == {"detail": "CSRF token missing or invalid"}


def test_cookie_writes_are_rejected_with_a_wrong_csrf_header(client, make_admin) -> None:
    make_admin("wrong-csrf@example.com", role=AdminRole.ADMIN)
    _browser_login(client, "wrong-csrf@example.com")

    response = client.post("/users", json=NEW_USER, headers={"X-CSRF-Token": "not-the-token"})

    assert response.status_code == 403


def test_cookie_writes_succeed_with_the_matching_csrf_header(client, make_admin) -> None:
    make_admin("csrf-ok@example.com", role=AdminRole.ADMIN)
    _browser_login(client, "csrf-ok@example.com")
    csrf_token = client.cookies.get("csrf_token")

    response = client.post("/users", json=NEW_USER, headers={"X-CSRF-Token": csrf_token})

    assert response.status_code == 201


def test_safe_requests_with_only_the_cookie_need_no_csrf_header(client, make_admin) -> None:
    make_admin("reader@example.com", role=AdminRole.VIEWER)
    _browser_login(client, "reader@example.com")

    assert client.get("/users").status_code == 200


def test_logout_clears_the_session(client, make_admin) -> None:
    make_admin("logout@example.com")
    _browser_login(client, "logout@example.com")
    assert client.get("/auth/me").status_code == 200

    response = client.post("/auth/logout")

    assert response.status_code == 204
    assert "max-age=0" in _cookie_header(response, "access_token").lower()
    assert client.get("/auth/me").status_code == 401


def test_logout_works_without_a_session(client) -> None:
    assert client.post("/auth/logout").status_code == 204


def test_expired_cookie_is_rejected(client, make_admin) -> None:
    admin = make_admin("expired-cookie@example.com")
    expired = create_access_token(str(admin.id), admin.role, expires_delta=timedelta(seconds=-60))
    client.cookies.set("access_token", expired)

    assert client.get("/auth/me").status_code == 401


def test_tampered_cookie_is_rejected(client) -> None:
    client.cookies.set("access_token", "not-a-real-jwt")

    response = client.get("/auth/me")

    assert response.status_code == 401
    assert response.json() == {"detail": "Invalid or expired token"}
