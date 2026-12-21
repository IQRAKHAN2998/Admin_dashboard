"""Notification events (Step 14).

Each function adds the notifications for one event to the caller's database session. None of them commit.
The caller commits together with the change that caused the event, so if that change fails and rolls back,
its notifications roll back too. Each event is written once, by the code path that performs it.

Recipients: active super admins and admins. Viewers never receive notifications.
"""

from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Admin, AdminRole, Notification, Order, Product, Transaction, User
from app.models.enums import NotificationType

LARGE_ORDER_THRESHOLD = Decimal("50000.00")
RECIPIENT_ROLES = (AdminRole.SUPER_ADMIN.value, AdminRole.ADMIN.value)


def recipient_admin_ids(db: Session) -> list[int]:
    """Active super admins and admins, lowest id first."""
    return list(
        db.scalars(
            select(Admin.id)
            .where(Admin.is_active.is_(True), Admin.role.in_(RECIPIENT_ROLES))
            .order_by(Admin.id)
        ).all()
    )


def _notify_recipients(
    db: Session,
    *,
    kind: NotificationType,
    title: str,
    message: str,
    link: str | None,
) -> None:
    for admin_id in recipient_admin_ids(db):
        db.add(
            Notification(
                admin_id=admin_id,
                type=kind.value,
                title=title,
                message=message,
                link=link,
                is_read=False,
            )
        )


def _pkr(amount: Decimal) -> str:
    return f"PKR {amount:,.2f}"


def notify_large_order(db: Session, order: Order) -> None:
    _notify_recipients(
        db,
        kind=NotificationType.LARGE_ORDER,
        title=f"Large order #{order.id}",
        message=f"Order #{order.id} was placed for {_pkr(Decimal(str(order.total_amount)))}.",
        link=f"/dashboard/orders/{order.id}",
    )


def notify_low_stock(db: Session, product: Product, *, stock: int) -> None:
    """stock is passed in because the caller has just read the value from the database."""
    _notify_recipients(
        db,
        kind=NotificationType.LOW_STOCK,
        title=f"Low stock: {product.name}",
        message=f"{product.name} has {stock} unit(s) left.",
        link=f"/dashboard/products/{product.id}",
    )


def notify_failed_payment(db: Session, order: Order, transaction: Transaction) -> None:
    _notify_recipients(
        db,
        kind=NotificationType.FAILED_PAYMENT,
        title=f"Failed payment on order #{order.id}",
        message=(
            f"A {transaction.payment_method.replace('_', ' ')} payment of "
            f"{_pkr(Decimal(str(transaction.amount)))} failed."
        ),
        link=f"/dashboard/orders/{order.id}",
    )


def notify_customer_created(db: Session, user: User) -> None:
    _notify_recipients(
        db,
        kind=NotificationType.ACCOUNT_CHANGE,
        title="Customer created",
        message=f"{user.name} ({user.email}) was added as a {user.status} customer.",
        link=f"/dashboard/users/{user.id}",
    )


def notify_customer_status_changed(db: Session, user: User, *, previous_status: str) -> None:
    _notify_recipients(
        db,
        kind=NotificationType.ACCOUNT_CHANGE,
        title="Customer status changed",
        message=f"{user.name} changed from {previous_status} to {user.status}.",
        link=f"/dashboard/users/{user.id}",
    )


def notify_customer_deleted(db: Session, user: User) -> None:
    _notify_recipients(
        db,
        kind=NotificationType.ACCOUNT_CHANGE,
        title="Customer deleted",
        message=f"{user.name} ({user.email}) was deleted.",
        link="/dashboard/users",
    )
