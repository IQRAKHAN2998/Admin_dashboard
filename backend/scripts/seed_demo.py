"""Load demo data into the database configured in .env.

Run from the backend/ folder after `alembic upgrade head`:

    python -m scripts.seed_demo

Optional: set SEED_ADMIN_PASSWORD (at least 8 characters) to choose the demo
admin password. If it is not set, a random password is generated and printed once.

Safe to run more than once: rows are matched by their natural key (admin email,
user email, product name) and existing rows are left unchanged. Demo orders are
only added to a customer who has no orders yet. Refuses to run when
ENVIRONMENT is "production".
"""
import os
import secrets
import sys
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.exc import OperationalError, ProgrammingError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.session import session_scope
from app.models import (
    Admin,
    AdminRole,
    Order,
    OrderItem,
    OrderStatus,
    PaymentMethod,
    Product,
    Transaction,
    TransactionStatus,
    User,
    UserStatus,
)

PASSWORD_ENV_VAR = "SEED_ADMIN_PASSWORD"
MIN_PASSWORD_LENGTH = 8
CENT = Decimal("0.01")

DEMO_ADMINS = [
    ("Demo Root", "root@example.com", AdminRole.SUPER_ADMIN),
    ("Demo Admin", "admin@example.com", AdminRole.ADMIN),
    ("Demo Viewer", "viewer@example.com", AdminRole.VIEWER),
]

DEMO_USERS = [
    ("Alice Adams", "alice@example.com", "+1-555-0101", UserStatus.ACTIVE),
    ("Bob Brown", "bob@example.com", "+1-555-0102", UserStatus.ACTIVE),
    ("Carol Chen", "carol@example.com", None, UserStatus.ACTIVE),
    ("Dan Diaz", "dan@example.com", "+1-555-0104", UserStatus.INACTIVE),
    ("Eve Evans", "eve@example.com", None, UserStatus.BLOCKED),
]

# name, description, price, stock, category
DEMO_PRODUCTS = [
    ("Wireless Mouse", "Compact 2.4 GHz optical mouse", Decimal("24.50"), 120, "Accessories"),
    ("USB-C Cable", "1 m braided USB-C to USB-C cable", Decimal("9.99"), 300, "Accessories"),
    ("Laptop Stand", "Adjustable aluminium laptop stand", Decimal("39.95"), 60, "Accessories"),
    ("Mechanical Keyboard", "Full-size keyboard with brown switches", Decimal("89.00"), 40, "Peripherals"),
    ("Webcam HD", "1080p webcam with built-in microphone", Decimal("59.00"), 0, "Peripherals"),
    ("27-inch Monitor", "27-inch IPS display, 1440p", Decimal("229.00"), 15, "Displays"),
]

# customer email, [(product name, quantity)], order status, payment method, transaction status
DEMO_ORDERS = [
    (
        "alice@example.com",
        [("Wireless Mouse", 2), ("USB-C Cable", 1)],
        OrderStatus.DELIVERED,
        PaymentMethod.CARD,
        TransactionStatus.SUCCEEDED,
    ),
    (
        "bob@example.com",
        [("Mechanical Keyboard", 1)],
        OrderStatus.SHIPPED,
        PaymentMethod.CARD,
        TransactionStatus.SUCCEEDED,
    ),
    (
        "carol@example.com",
        [("27-inch Monitor", 1), ("Laptop Stand", 1)],
        OrderStatus.PENDING,
        PaymentMethod.BANK_TRANSFER,
        TransactionStatus.PENDING,
    ),
]


def _get_or_create(db: Session, model, lookup: dict, values: dict):
    """Return (instance, created). Matches on the lookup fields only."""
    instance = db.scalar(select(model).filter_by(**lookup))
    if instance is not None:
        return instance, False
    instance = model(**lookup, **values)
    db.add(instance)
    db.flush()
    return instance, True


def _seed(db: Session, admin_password: str) -> dict[str, int]:
    created = {"admins": 0, "users": 0, "products": 0, "orders": 0}

    password_hash = hash_password(admin_password)
    for name, email, role in DEMO_ADMINS:
        _, is_new = _get_or_create(
            db,
            Admin,
            {"email": email},
            {
                "name": name,
                "hashed_password": password_hash,
                "role": role.value,
                "is_active": True,
            },
        )
        created["admins"] += int(is_new)

    customers: dict[str, User] = {}
    for name, email, phone, status in DEMO_USERS:
        user, is_new = _get_or_create(
            db,
            User,
            {"email": email},
            {"name": name, "phone": phone, "status": status.value},
        )
        customers[email] = user
        created["users"] += int(is_new)

    products: dict[str, Product] = {}
    for name, description, price, stock, category in DEMO_PRODUCTS:
        product, is_new = _get_or_create(
            db,
            Product,
            {"name": name},
            {
                "description": description,
                "price": price,
                "stock": stock,
                "category": category,
            },
        )
        products[name] = product
        created["products"] += int(is_new)

    for email, lines, order_status, payment_method, payment_status in DEMO_ORDERS:
        customer = customers[email]
        existing_orders = db.scalar(
            select(func.count()).select_from(Order).where(Order.user_id == customer.id)
        )
        if existing_orders:
            continue

        items: list[OrderItem] = []
        total = Decimal("0.00")
        for product_name, quantity in lines:
            product = products[product_name]
            subtotal = (product.price * quantity).quantize(CENT)
            total += subtotal
            items.append(
                OrderItem(
                    product_id=product.id,
                    quantity=quantity,
                    unit_price=product.price,
                    subtotal=subtotal,
                )
            )

        order = Order(
            user_id=customer.id,
            total_amount=total,
            status=order_status.value,
            items=items,
        )
        db.add(order)
        db.flush()

        db.add(
            Transaction(
                order_id=order.id,
                amount=total,
                payment_method=payment_method.value,
                status=payment_status.value,
            )
        )
        created["orders"] += 1

    db.flush()
    return created


def main() -> int:
    settings = get_settings()
    if settings.environment.strip().lower() == "production":
        print("Refusing to seed demo data: ENVIRONMENT is set to 'production'.", file=sys.stderr)
        return 1

    admin_password = os.getenv(PASSWORD_ENV_VAR, "")
    generated_password = False
    if admin_password:
        if len(admin_password) < MIN_PASSWORD_LENGTH:
            print(
                f"{PASSWORD_ENV_VAR} must be at least {MIN_PASSWORD_LENGTH} characters.",
                file=sys.stderr,
            )
            return 1
    else:
        admin_password = secrets.token_urlsafe(12)
        generated_password = True

    try:
        with session_scope() as db:
            created = _seed(db, admin_password)
    except (OperationalError, ProgrammingError) as exc:
        # Log the exception type only, so connection details never reach the console.
        print(
            f"Database error ({type(exc).__name__}). Check that PostgreSQL is running "
            "and that `alembic upgrade head` has been applied.",
            file=sys.stderr,
        )
        return 1

    print("Demo data loaded. Rows created this run:")
    for table, count in created.items():
        print(f"  {table}: {count}")
    if generated_password:
        print(f"Demo admin password (shown once, same for all demo admins): {admin_password}")
        print(f"Set {PASSWORD_ENV_VAR} to choose your own password next time.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
