class ServiceError(Exception):
    """Business-rule failure. main.py turns these into JSON responses with status_code."""

    status_code: int = 409


class NotFoundError(ServiceError):
    status_code = 404


class ConflictError(ServiceError):
    """The request conflicts with current state (duplicate, insufficient stock, invalid transition, etc.)."""

    status_code = 409


class FieldError(ServiceError):
    """A 422 about one field whose value is valid alone but not in combination with another
    (for example, a date range that ends before it starts). main.py renders it with the same
    body as request validation errors."""

    status_code = 422

    def __init__(self, field: str, message: str) -> None:
        super().__init__(message)
        self.field = field
        self.message = message
