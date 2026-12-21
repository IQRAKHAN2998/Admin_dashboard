"""OpenAPI contract checks (Step 16).

The frontend's TypeScript types are generated from this schema (frontend/src/types/api.gen.ts). These tests
fail when a route the frontend calls is renamed or removed, so the change shows up here before it breaks the UI.
The schema is built from route definitions only, so no database is needed.
"""
from app.main import app

# (path, method) for every operation the frontend calls. Keep this list in step with frontend/src/features and pages.
FRONTEND_OPERATIONS: set[tuple[str, str]] = {
    ("/health", "get"),
    ("/auth/csrf", "get"),
    ("/auth/login", "post"),
    ("/auth/logout", "post"),
    ("/auth/me", "get"),
    ("/auth/me", "patch"),
    ("/auth/change-password", "post"),
    ("/users", "get"),
    ("/users", "post"),
    ("/users/{user_id}", "get"),
    ("/users/{user_id}", "patch"),
    ("/users/{user_id}", "delete"),
    ("/users/{user_id}/orders", "get"),
    ("/products", "get"),
    ("/products", "post"),
    ("/products/categories", "get"),
    ("/products/{product_id}", "get"),
    ("/products/{product_id}", "patch"),
    ("/products/{product_id}", "delete"),
    ("/products/{product_id}/sales", "get"),
    ("/orders", "get"),
    ("/orders", "post"),
    ("/orders/preview", "post"),
    ("/orders/{order_id}", "get"),
    ("/orders/{order_id}/status", "patch"),
    ("/orders/{order_id}/transactions", "get"),
    ("/orders/{order_id}/transactions", "post"),
    ("/admins", "get"),
    ("/admins", "post"),
    ("/admins/{admin_id}", "get"),
    ("/admins/{admin_id}", "patch"),
    ("/settings", "get"),
    ("/settings", "patch"),
    ("/dashboard/summary", "get"),
    ("/notifications", "get"),
    ("/notifications/unread-count", "get"),
    ("/notifications/read-all", "post"),
    ("/notifications/{notification_id}/read", "patch"),
    ("/analytics/report", "get"),
}


def _schema() -> dict:
    return app.openapi()


def test_schema_builds_without_a_database() -> None:
    schema = _schema()

    assert schema["openapi"].startswith("3.")
    assert schema["info"]["title"] == app.title


def test_every_operation_the_frontend_calls_exists() -> None:
    paths = _schema()["paths"]

    missing = sorted(
        f"{method.upper()} {path}"
        for path, method in FRONTEND_OPERATIONS
        if method not in paths.get(path, {})
    )

    assert missing == []


def test_admin_schema_has_the_fields_the_frontend_types_expect() -> None:
    admin = _schema()["components"]["schemas"]["AdminRead"]
    properties = set(admin["properties"])

    assert {"id", "name", "email", "role", "is_active", "created_at"} <= properties
    # The password hash must never appear in any response schema the frontend uses.
    assert "hashed_password" not in properties
