import pytest

from app.models import AdminRole


@pytest.fixture
def sender_headers(make_admin, auth_header):
    return auth_header(make_admin("sender@example.com", role=AdminRole.ADMIN))


@pytest.fixture
def recipient(make_admin):
    return make_admin("recipient@example.com", role=AdminRole.VIEWER)


@pytest.fixture
def recipient_headers(recipient, auth_header):
    return auth_header(recipient)


@pytest.fixture
def other_headers(make_admin, auth_header):
    return auth_header(make_admin("other@example.com", role=AdminRole.VIEWER))


@pytest.fixture
def viewer_headers(make_admin, auth_header):
    return auth_header(make_admin("viewer@example.com", role=AdminRole.VIEWER))


def _notify(client, headers, admin_id, title="Low stock"):
    response = client.post(
        "/notifications",
        json={"admin_id": admin_id, "title": title, "message": "Mug stock is below 5"},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_admin_sends_notification_to_another_admin(client, sender_headers, recipient) -> None:
    body = _notify(client, sender_headers, recipient.id)
    assert body["admin_id"] == recipient.id
    assert body["is_read"] is False


def test_viewer_cannot_send_notifications(client, viewer_headers, recipient) -> None:
    response = client.post(
        "/notifications",
        json={"admin_id": recipient.id, "title": "Hi", "message": "Hello"},
        headers=viewer_headers,
    )
    assert response.status_code == 403


def test_notification_for_unknown_admin_returns_404(client, sender_headers) -> None:
    response = client.post(
        "/notifications",
        json={"admin_id": 9999, "title": "Hi", "message": "Hello"},
        headers=sender_headers,
    )
    assert response.status_code == 404


def test_recipient_sees_only_their_own_notifications(client, sender_headers, recipient_headers, recipient, other_headers) -> None:
    _notify(client, sender_headers, recipient.id)

    mine = client.get("/notifications", headers=recipient_headers).json()
    assert mine["total"] == 1

    others = client.get("/notifications", headers=other_headers).json()
    assert others["total"] == 0


def test_mark_read_and_filter_unread(client, sender_headers, recipient_headers, recipient) -> None:
    notification = _notify(client, sender_headers, recipient.id)

    response = client.patch(f"/notifications/{notification['id']}/read", headers=recipient_headers)
    assert response.status_code == 200
    assert response.json()["is_read"] is True

    # Marking an already-read notification again is harmless
    assert client.patch(f"/notifications/{notification['id']}/read", headers=recipient_headers).status_code == 200

    unread = client.get("/notifications?is_read=false", headers=recipient_headers).json()
    assert unread["total"] == 0


def test_other_admins_cannot_mark_someone_elses_notification(client, sender_headers, recipient, other_headers) -> None:
    notification = _notify(client, sender_headers, recipient.id)
    response = client.patch(f"/notifications/{notification['id']}/read", headers=other_headers)
    # 404 rather than 403, so the notification's existence is not revealed
    assert response.status_code == 404


def test_notifications_require_authentication(client) -> None:
    assert client.get("/notifications").status_code == 401
