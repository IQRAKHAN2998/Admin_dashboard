from datetime import date

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Order, User, UserStatus
from app.schemas.user import UserCreate, UserUpdate
from app.services import events, order_service
from app.services.errors import ConflictError, NotFoundError
from app.services.pagination import PageParams, paginate

EMAIL_TAKEN = "A user with this email already exists"


def list_users(
    db: Session,
    *,
    search: str | None,
    status: UserStatus | None,
    page: PageParams,
) -> tuple[list[User], int]:
    statement = select(User).order_by(User.id)
    if search:
        statement = statement.where(
            or_(
                User.name.icontains(search, autoescape=True),
                User.email.icontains(search, autoescape=True),
            )
        )
    if status is not None:
        statement = statement.where(User.status == status.value)
    return paginate(db, statement, page)


def get_user(db: Session, user_id: int) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise NotFoundError("User not found")
    return user


def _ensure_email_free(db: Session, email: str, exclude_id: int | None = None) -> None:
    statement = select(User.id).where(User.email == email)
    if exclude_id is not None:
        statement = statement.where(User.id != exclude_id)
    if db.scalar(statement.limit(1)) is not None:
        raise ConflictError(EMAIL_TAKEN)


def create_user(db: Session, data: UserCreate) -> User:
    _ensure_email_free(db, data.email)
    user = User(name=data.name, email=data.email, phone=data.phone, status=data.status.value)
    db.add(user)
    try:
        db.flush()
        events.notify_customer_created(db, user)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictError(EMAIL_TAKEN) from exc
    db.refresh(user)
    return user


def update_user(db: Session, user_id: int, data: UserUpdate) -> User:
    user = get_user(db, user_id)
    previous_status = user.status
    changes = data.model_dump(exclude_unset=True)

    if "email" in changes:
        _ensure_email_free(db, changes["email"], exclude_id=user.id)

    for field, value in changes.items():
        if isinstance(value, UserStatus):
            value = value.value
        setattr(user, field, value)

    try:
        if "status" in changes and user.status != previous_status:
            events.notify_customer_status_changed(db, user, previous_status=previous_status)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictError(EMAIL_TAKEN) from exc
    db.refresh(user)
    return user


def delete_user(db: Session, user_id: int) -> None:
    user = get_user(db, user_id)
    order_count = db.scalar(select(func.count(Order.id)).where(Order.user_id == user.id)) or 0
    if order_count:
        raise ConflictError("User has orders and cannot be deleted. Disable the account instead.")
    events.notify_customer_deleted(db, user)
    db.delete(user)
    db.commit()


def list_user_orders(
    db: Session,
    *,
    user_id: int,
    created_from: date | None,
    created_to: date | None,
    page: PageParams,
) -> tuple[list[Order], int]:
    """Order history for one customer, newest first. Raises NotFoundError if the customer does not exist."""
    get_user(db, user_id)
    return order_service.list_orders(
        db,
        status=None,
        user_id=user_id,
        created_from=created_from,
        created_to=created_to,
        page=page,
    )
