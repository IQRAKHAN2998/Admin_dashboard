from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query
from fastapi import status as http_status

from app.api.deps import CurrentAdmin, DbSession
from app.api.pagination import PageQuery, page_response
from app.api.permissions import WriteAdmin
from app.models import Order, OrderStatus, Transaction
from app.schemas.common import Page
from app.schemas.order import (
    OrderCreate,
    OrderPreviewRead,
    OrderPreviewRequest,
    OrderRead,
    OrderStatusUpdate,
    TransactionCreate,
    TransactionRead,
)
from app.services import order_service

router = APIRouter(prefix="/orders", tags=["orders"])


@router.get("", response_model=Page[OrderRead])
def list_orders(
    _: CurrentAdmin,
    db: DbSession,
    page: PageQuery,
    status: OrderStatus | None = None,
    user_id: Annotated[int | None, Query(gt=0)] = None,
    created_from: date | None = None,
    created_to: date | None = None,
) -> dict:
    """Orders list. created_from and created_to are inclusive UTC calendar dates."""
    items, total = order_service.list_orders(
        db,
        status=status,
        user_id=user_id,
        created_from=created_from,
        created_to=created_to,
        page=page,
    )
    return page_response(items, total, page, OrderRead)


@router.get("/{order_id}", response_model=OrderRead)
def get_order(order_id: int, _: CurrentAdmin, db: DbSession) -> Order:
    return order_service.get_order(db, order_id)


@router.post("", response_model=OrderRead, status_code=http_status.HTTP_201_CREATED)
def create_order(body: OrderCreate, _: WriteAdmin, db: DbSession) -> Order:
    return order_service.create_order(db, body)


@router.post("/preview", response_model=OrderPreviewRead)
def preview_order(body: OrderPreviewRequest, _: WriteAdmin, db: DbSession) -> OrderPreviewRead:
    """Live total and stock check for the create form. Reserves nothing."""
    return order_service.preview_order(db, body)


@router.patch("/{order_id}/status", response_model=OrderRead)
def update_order_status(order_id: int, body: OrderStatusUpdate, _: WriteAdmin, db: DbSession) -> Order:
    return order_service.update_order_status(db, order_id, body.status)


@router.get("/{order_id}/transactions", response_model=list[TransactionRead])
def list_transactions(order_id: int, _: CurrentAdmin, db: DbSession) -> list[Transaction]:
    return order_service.list_transactions(db, order_id)


@router.post(
    "/{order_id}/transactions",
    response_model=TransactionRead,
    status_code=http_status.HTTP_201_CREATED,
)
def record_transaction(order_id: int, body: TransactionCreate, _: WriteAdmin, db: DbSession) -> Transaction:
    return order_service.record_transaction(db, order_id, body)
