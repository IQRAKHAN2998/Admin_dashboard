import time
from datetime import timedelta

import jwt
from sqlalchemy import select

from app.core.config import get_settings
from app.core.security import ACCESS_TOKEN_TYPE, JWT_ALGORITHM, create_access_token, verify_password
from app.models import Admin, AdminRole

PASSWORD = "Correct-horse-1"
REGISTER_BODY = {"name": "Root", "email": "Root@Example.com", "password": PASSWORD}


def browser_login(client, email: str, password: str = PASSWORD):
    """Sign in the way the browser does: fetch the CSRF cookie, then send it back in the header."""
    client.get("/auth/csrf")
    return client.post(
        "/auth/login",
        json={"email": email, "password": password},
        headers={"X-CSRF-Token": client.cookies.get("csrf_token") or ""},
    )


# ---------- Registration ----------

def test_first_registration_creates_super_admin(client) -> None:
    response = client.post("/auth/register", json=REGISTER_BODY)

    assert response.status_code == 201
    body = response.json()
    assert body["email"] == "root@example.com"
    assert body["role"] == AdminRole.SUPER_ADMIN.value
    assert body["is_active"] is True
    assert "hashed_password" not in body
    assert "password" not in body


def test_registration_ignores_client_supplied_role(client) -> None:
    response = client.post("/auth/register", json={**REGISTER_BODY, "role": "viewer"})
    assert response.status_code == 201
    assert response.json()["role"] == AdminRole.SUPER_ADMIN.value


def test_registration_is_closed_once_an_admin_exists(client, make_admin) -> None:
    make_admin("existing@example.com")
    response = client.post("/auth/register", json=REGISTER_BODY)
    assert response.status_code == 403


def test_registration_rejects_weak_passwords(client) -> None:
    for weak in ["short1", "abcdefghij", "12345678"]:
        response = client.post("/auth/register", json={**REGISTER_BODY, "password": weak})
        assert response.status_code == 422, weak


def test_registration_rejects_passwords_over_bcrypt_limit(client) -> None:
    # 80 bytes: bcrypt would silently ignore everything after byte 72
    response = client.post("/auth/register", json={**REGISTER_BODY, "password": "a1" * 40})
    assert response.status_code == 422


def test_registration_rejects_invalid_email(client) -> None:
    response = client.post("/auth/register", json={**REGISTER_BODY, "email": "not-an-email"})
    assert response.status_code == 422


def test_password_is_stored_as_bcrypt_hash(client, session_factory) -> None:
    client.post("/auth/register", json=REGISTER_BODY)

    with session_factory() as session:
        admin = session.scalars(select(Admin)).one()
        assert admin.hashed_password != PASSWORD
        assert admin.hashed_password.startswith("$2")
        assert verify_password(PASSWORD, admin.hashed_password)


# ---------- Browser login (cookie session) ----------

def test_browser_login_does_not_expose_the_token_in_the_body(client, make_admin) -> None:
    make_admin("alice@example.com")
    response = browser_login(client, "alice@example.com")

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"expires_in"}
    assert body["expires_in"] > 0
    assert "access_token" not in body
    assert "access_token" in client.cookies  # the token lives only in the HttpOnly cookie


def test_browser_login_email_is_case_insensitive(client, make_admin) -> None:
    make_admin("alice@example.com")
    assert browser_login(client, "ALICE@Example.com").status_code == 200


def test_browser_login_wrong_password_returns_401(client, make_admin) -> None:
    make_admin("alice@example.com")
    response = browser_login(client, "alice@example.com", "wrong-pass-1")

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid email or password"
    assert response.headers["WWW-Authenticate"] == "Bearer"


def test_browser_login_unknown_email_gives_the_same_response(client, make_admin) -> None:
    make_admin("alice@example.com")
    wrong_password = browser_login(client, "alice@example.com", "wrong-pass-1")
    unknown_email = browser_login(client, "nobody@example.com", PASSWORD)

    assert unknown_email.status_code == wrong_password.status_code == 401
    assert unknown_email.json() == wrong_password.json()


def test_inactive_account_cannot_log_in(client, make_admin) -> None:
    make_admin("bob@example.com", is_active=False)

    with_correct_password = browser_login(client, "bob@example.com", PASSWORD)
    assert with_correct_password.status_code == 403
    assert with_correct_password.json()["detail"] == "This account is disabled"

    # Without the password, the disabled state is not revealed
    with_wrong_password = browser_login(client, "bob@example.com", "wrong-pass-1")
    assert with_wrong_password.status_code == 401


def test_login_rejects_missing_password(client) -> None:
    response = client.post("/auth/login", json={"email": "alice@example.com"})
    assert response.status_code == 422


# ---------- Bearer token (API clients) ----------

def test_token_endpoint_returns_a_bearer_token_in_the_body(client, make_admin) -> None:
    make_admin("alice-api@example.com")
    response = client.post("/auth/token", json={"email": "alice-api@example.com", "password": PASSWORD})

    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in"] > 0
    assert body["access_token"]
    # API clients get no cookies, so nothing is set in the browser
    assert "set-cookie" not in response.headers


def test_bearer_token_from_the_token_endpoint_authenticates_requests(client, make_admin) -> None:
    make_admin("api-user@example.com", role=AdminRole.VIEWER)
    token = client.post("/auth/token", json={"email": "api-user@example.com", "password": PASSWORD}).json()[
        "access_token"
    ]

    response = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 200
    assert response.json()["email"] == "api-user@example.com"


def test_token_endpoint_rejects_wrong_password(client, make_admin) -> None:
    make_admin("api-wrong@example.com")
    response = client.post("/auth/token", json={"email": "api-wrong@example.com", "password": "wrong-pass-1"})

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid email or password"


def test_token_endpoint_refuses_disabled_accounts(client, make_admin) -> None:
    make_admin("api-disabled@example.com", is_active=False)
    response = client.post("/auth/token", json={"email": "api-disabled@example.com", "password": PASSWORD})

    assert response.status_code == 403
    assert response.json()["detail"] == "This account is disabled"


# ---------- Protected routes ----------

def test_me_returns_current_admin(client, make_admin, auth_header) -> None:
    admin = make_admin("carol@example.com", role=AdminRole.VIEWER)
    response = client.get("/auth/me", headers=auth_header(admin))

    assert response.status_code == 200
    assert response.json()["email"] == "carol@example.com"
    assert response.json()["role"] == AdminRole.VIEWER.value


def test_me_requires_authentication(client) -> None:
    response = client.get("/auth/me")
    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"


def test_me_rejects_non_bearer_scheme(client) -> None:
    response = client.get("/auth/me", headers={"Authorization": "Basic dXNlcjpwYXNz"})
    assert response.status_code == 401


def test_me_rejects_malformed_token(client) -> None:
    response = client.get("/auth/me", headers={"Authorization": "Bearer not-a-jwt"})
    assert response.status_code == 401


def test_me_rejects_expired_token(client, make_admin) -> None:
    admin = make_admin("dave@example.com")
    expired = create_access_token(str(admin.id), admin.role, expires_delta=timedelta(seconds=-60))
    response = client.get("/auth/me", headers={"Authorization": f"Bearer {expired}"})
    assert response.status_code == 401


def test_me_rejects_token_signed_with_another_key(client, make_admin) -> None:
    admin = make_admin("erin@example.com")
    now = int(time.time())
    forged = jwt.encode(
        {"sub": str(admin.id), "role": "super_admin", "type": ACCESS_TOKEN_TYPE, "iat": now, "exp": now + 600},
        "another-key-that-is-long-enough-for-hs256",
        algorithm=JWT_ALGORITHM,
    )
    response = client.get("/auth/me", headers={"Authorization": f"Bearer {forged}"})
    assert response.status_code == 401


def test_me_rejects_token_for_missing_admin(client) -> None:
    token = create_access_token(subject="999", role="admin")
    response = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 401


def test_deactivated_admin_loses_access_immediately(client, make_admin, auth_header, session_factory) -> None:
    admin = make_admin("frank@example.com")
    headers = auth_header(admin)
    assert client.get("/auth/me", headers=headers).status_code == 200

    with session_factory() as session:
        session.get(Admin, admin.id).is_active = False
        session.commit()

    # The token has not expired, but the database says the account is disabled
    assert client.get("/auth/me", headers=headers).status_code == 401


def test_role_is_read_from_database_not_token(client, make_admin, session_factory) -> None:
    # Token claims super_admin, but the stored role is viewer
    admin = make_admin("gina@example.com", role=AdminRole.VIEWER)
    token = create_access_token(str(admin.id), AdminRole.SUPER_ADMIN.value)
    response = client.post(
        "/admins",
        json={"name": "New", "email": "new@example.com", "password": PASSWORD},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code == 403


# ---------- Role-based access control ----------

NEW_ADMIN_BODY = {"name": "New Admin", "email": "new.admin@example.com", "password": PASSWORD}


def test_create_admin_requires_authentication(client) -> None:
    response = client.post("/admins", json=NEW_ADMIN_BODY)
    assert response.status_code == 401


def test_viewer_cannot_create_admins(client, make_admin, auth_header) -> None:
    viewer = make_admin("viewer@example.com", role=AdminRole.VIEWER)
    response = client.post("/admins", json=NEW_ADMIN_BODY, headers=auth_header(viewer))
    assert response.status_code == 403


def test_admin_role_cannot_create_admins(client, make_admin, auth_header) -> None:
    regular = make_admin("regular@example.com", role=AdminRole.ADMIN)
    response = client.post("/admins", json=NEW_ADMIN_BODY, headers=auth_header(regular))
    assert response.status_code == 403


def test_super_admin_creates_admin_with_requested_role(client, make_admin, auth_header) -> None:
    super_admin = make_admin("boss@example.com", role=AdminRole.SUPER_ADMIN)
    response = client.post(
        "/admins",
        json={**NEW_ADMIN_BODY, "role": "admin"},
        headers=auth_header(super_admin),
    )

    assert response.status_code == 201
    assert response.json()["role"] == "admin"
    assert "hashed_password" not in response.json()

    # The new account can log in with the password it was given
    login = browser_login(client, NEW_ADMIN_BODY["email"], PASSWORD)
    assert login.status_code == 200


def test_create_admin_defaults_role_to_viewer(client, make_admin, auth_header) -> None:
    super_admin = make_admin("boss2@example.com", role=AdminRole.SUPER_ADMIN)
    response = client.post("/admins", json=NEW_ADMIN_BODY, headers=auth_header(super_admin))
    assert response.status_code == 201
    assert response.json()["role"] == AdminRole.VIEWER.value


def test_create_admin_rejects_unknown_role(client, make_admin, auth_header) -> None:
    super_admin = make_admin("boss3@example.com", role=AdminRole.SUPER_ADMIN)
    response = client.post(
        "/admins",
        json={**NEW_ADMIN_BODY, "role": "root"},
        headers=auth_header(super_admin),
    )
    assert response.status_code == 422


def test_create_admin_rejects_duplicate_email_case_insensitively(client, make_admin, auth_header) -> None:
    super_admin = make_admin("boss4@example.com", role=AdminRole.SUPER_ADMIN)
    make_admin("dup@example.com")
    response = client.post(
        "/admins",
        json={**NEW_ADMIN_BODY, "email": "DUP@example.com"},
        headers=auth_header(super_admin),
    )
    assert response.status_code == 409


def test_create_admin_rejects_weak_password(client, make_admin, auth_header) -> None:
    super_admin = make_admin("boss5@example.com", role=AdminRole.SUPER_ADMIN)
    response = client.post(
        "/admins",
        json={**NEW_ADMIN_BODY, "password": "password"},
        headers=auth_header(super_admin),
    )
    assert response.status_code == 422


# ---------- Own profile and password (any active admin) ----------

NEW_PASSWORD = "Brand-new-2"


def test_update_display_name_trims_and_returns_the_admin(client, make_admin, auth_header) -> None:
    admin = make_admin("gwen@example.com")
    response = client.patch("/auth/me", json={"name": "  Gwen Stacy  "}, headers=auth_header(admin))

    assert response.status_code == 200
    assert response.json()["name"] == "Gwen Stacy"
    assert response.json()["email"] == "gwen@example.com"
    assert "hashed_password" not in response.json()


def test_update_display_name_rejects_blank_name(client, make_admin, auth_header) -> None:
    admin = make_admin("gwen2@example.com")
    response = client.patch("/auth/me", json={"name": "   "}, headers=auth_header(admin))

    assert response.status_code == 422
    assert response.json()["errors"][0]["field"] == "name"


def test_update_display_name_requires_authentication(client) -> None:
    assert client.patch("/auth/me", json={"name": "Anyone"}).status_code == 401


def test_change_password_replaces_the_password(client, make_admin, auth_header) -> None:
    admin = make_admin("hal@example.com")
    response = client.post(
        "/auth/change-password",
        json={"current_password": PASSWORD, "new_password": NEW_PASSWORD},
        headers=auth_header(admin),
    )

    assert response.status_code == 204
    old = browser_login(client, "hal@example.com", PASSWORD)
    new = browser_login(client, "hal@example.com", NEW_PASSWORD)
    assert old.status_code == 401
    assert new.status_code == 200


def test_any_active_admin_can_change_their_own_password(client, make_admin, auth_header) -> None:
    viewer = make_admin("viewer-pw@example.com", role=AdminRole.VIEWER)
    response = client.post(
        "/auth/change-password",
        json={"current_password": PASSWORD, "new_password": NEW_PASSWORD},
        headers=auth_header(viewer),
    )
    assert response.status_code == 204


def test_change_password_rejects_wrong_current_password_with_400(client, make_admin, auth_header) -> None:
    admin = make_admin("ivan@example.com")
    response = client.post(
        "/auth/change-password",
        json={"current_password": "wrong-pass-1", "new_password": NEW_PASSWORD},
        headers=auth_header(admin),
    )

    assert response.status_code == 400
    assert response.json() == {"detail": "Current password is incorrect"}
    # The password did not change
    assert browser_login(client, "ivan@example.com", PASSWORD).status_code == 200


def test_change_password_rejects_over_limit_current_password_as_incorrect(client, make_admin, auth_header) -> None:
    admin = make_admin("ivan2@example.com")
    response = client.post(
        "/auth/change-password",
        json={"current_password": "a1" * 40, "new_password": NEW_PASSWORD},
        headers=auth_header(admin),
    )
    assert response.status_code == 400
    assert response.json() == {"detail": "Current password is incorrect"}


def test_change_password_rejects_reusing_the_current_password(client, make_admin, auth_header) -> None:
    admin = make_admin("judy@example.com")
    response = client.post(
        "/auth/change-password",
        json={"current_password": PASSWORD, "new_password": PASSWORD},
        headers=auth_header(admin),
    )
    assert response.status_code == 400
    assert response.json() == {"detail": "New password must be different from the current password"}


def test_change_password_applies_the_password_policy(client, make_admin, auth_header) -> None:
    admin = make_admin("kim@example.com")
    response = client.post(
        "/auth/change-password",
        json={"current_password": PASSWORD, "new_password": "short1"},
        headers=auth_header(admin),
    )
    assert response.status_code == 422
    assert response.json()["errors"][0]["field"] == "new_password"


def test_change_password_requires_authentication(client) -> None:
    response = client.post("/auth/change-password", json={"current_password": PASSWORD, "new_password": NEW_PASSWORD})
    assert response.status_code == 401
