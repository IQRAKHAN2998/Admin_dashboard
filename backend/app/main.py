from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.admins import router as admins_router
from app.api.analytics import router as analytics_router
from app.api.settings import router as settings_router
from app.api.auth import router as auth_router
from app.api.dashboard import router as dashboard_router
from app.api.health import router as health_router
from app.api.notifications import router as notifications_router
from app.api.orders import router as orders_router
from app.api.products import router as products_router
from app.api.users import router as users_router
from app.core.config import get_settings
from app.services.errors import FieldError, ServiceError

settings = get_settings()

app = FastAPI(title=settings.app_name)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(auth_router)
app.include_router(admins_router)
app.include_router(analytics_router)
app.include_router(settings_router)
app.include_router(users_router)
app.include_router(products_router)
app.include_router(orders_router)
app.include_router(notifications_router)
app.include_router(dashboard_router)

VALIDATION_FAILED_DETAIL = "Request validation failed"
REQUEST_LOCATIONS = {"body", "query", "path", "header", "cookie"}
PYDANTIC_VALUE_ERROR_PREFIX = "Value error, "


def _field_name(location: tuple[object, ...]) -> str:
    """Turn ("body", "items", 0, "quantity") into "items.0.quantity"."""
    parts = [str(part) for part in location]
    if parts and parts[0] in REQUEST_LOCATIONS:
        parts = parts[1:]
    return ".".join(parts) or "request"


def _clean_message(message: str) -> str:
    """Drop the "Value error, " prefix that pydantic adds to validator messages."""
    if message.startswith(PYDANTIC_VALUE_ERROR_PREFIX):
        return message[len(PYDANTIC_VALUE_ERROR_PREFIX):]
    return message


def _validation_response(errors: list[dict[str, str]]) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={"detail": VALIDATION_FAILED_DETAIL, "errors": errors},
    )


@app.exception_handler(RequestValidationError)
def handle_request_validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
    return _validation_response(
        [
            {"field": _field_name(error["loc"]), "message": _clean_message(error["msg"])}
            for error in exc.errors()
        ]
    )


@app.exception_handler(FieldError)
def handle_field_error(_: Request, exc: FieldError) -> JSONResponse:
    return _validation_response([{"field": exc.field, "message": exc.message}])


@app.exception_handler(ServiceError)
def handle_service_error(_: Request, exc: ServiceError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"detail": str(exc)})


@app.get("/")
def root() -> dict[str, str]:
    return {"message": f"{settings.app_name} is running"}
