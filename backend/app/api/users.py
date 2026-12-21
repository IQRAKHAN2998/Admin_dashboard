from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query
from fastapi import status as http_status

from app.api.deps import CurrentAdmin, DbSession, SuperAdmin
from app.api.pagination import PageQuery, page_response
from app.api.permissions import WriteAdmin
from app.models import User, UserStatus
from app.schemas.common import Page
from app.schemas.order import OrderRead
from app.schemas.user import UserCreate, UserRead, UserUpdate
from app.services import user_service

router = APIRouter(prefix="/users", tags=["users"])


@router.get("", response_model=Page[UserRead])
def list_users(
    _: CurrentAdmin,
    db: DbSession,
    page: PageQuery,
    search: Annotated[str | None, Query(max_length=100)] = None,
    status: UserStatus | None = None,
) -> dict:
    items, total = user_service.list_users(db, search=search, status=status, page=page)
    return page_response(items, total, page, UserRead)


@router.get("/{user_id}", response_model=UserRead)
def get_user(user_id: int, _: CurrentAdmin, db: DbSession) -> User:
    return user_service.get_user(db, user_id)


@router.get("/{user_id}/orders", response_model=Page[OrderRead])
def list_user_orders(
    user_id: int,
    _: CurrentAdmin,
    db: DbSession,
    page: PageQuery,
    created_from: date | None = None,
    created_to: date | None = None,
) -> dict:
    """A customer's order history, newest first. Dates are inclusive UTC calendar days."""
    items, total = user_service.list_user_orders(
        db,
        user_id=user_id,
        created_from=created_from,
        created_to=created_to,
        page=page,
    )
    return page_response(items, total, page, OrderRead)


@router.post("", response_model=UserRead, status_code=http_status.HTTP_201_CREATED)
def create_user(body: UserCreate, _: WriteAdmin, db: DbSession) -> User:
    return user_service.create_user(db, body)


@router.patch("/{user_id}", response_model=UserRead)
def update_user(user_id: int, body: UserUpdate, _: WriteAdmin, db: DbSession) -> User:
    return user_service.update_user(db, user_id, body)


@router.delete("/{user_id}", status_code=http_status.HTTP_204_NO_CONTENT)
def delete_user(user_id: int, _: SuperAdmin, db: DbSession) -> None:
    user_service.delete_user(db, user_id)
