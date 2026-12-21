"""System settings (Step 15): display timezone, default currency, and low-stock threshold.

A setting that has never been saved takes its default, so existing behaviour is unchanged until a super admin
changes it. The low-stock threshold default is 5, the value that was previously fixed in the code.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AppSetting
from app.schemas.settings import SettingsRead, SettingsUpdate

KEY_DISPLAY_TIMEZONE = "display_timezone"
KEY_DEFAULT_CURRENCY = "default_currency"
KEY_LOW_STOCK_THRESHOLD = "low_stock_threshold"

DEFAULT_DISPLAY_TIMEZONE = "Asia/Karachi"
DEFAULT_CURRENCY = "PKR"
DEFAULT_LOW_STOCK_THRESHOLD = 5

DEFAULTS: dict[str, str] = {
    KEY_DISPLAY_TIMEZONE: DEFAULT_DISPLAY_TIMEZONE,
    KEY_DEFAULT_CURRENCY: DEFAULT_CURRENCY,
    KEY_LOW_STOCK_THRESHOLD: str(DEFAULT_LOW_STOCK_THRESHOLD),
}


def _stored_values(db: Session) -> dict[str, str]:
    """Saved values merged over the defaults."""
    values = dict(DEFAULTS)
    for row in db.scalars(select(AppSetting)).all():
        values[row.key] = row.value
    return values


def read_settings(db: Session) -> SettingsRead:
    values = _stored_values(db)
    return SettingsRead(
        display_timezone=values[KEY_DISPLAY_TIMEZONE],
        default_currency=values[KEY_DEFAULT_CURRENCY],
        low_stock_threshold=int(values[KEY_LOW_STOCK_THRESHOLD]),
    )


def low_stock_threshold(db: Session) -> int:
    """The current low-stock threshold. Products at or below it count as low stock."""
    return int(_stored_values(db)[KEY_LOW_STOCK_THRESHOLD])


def update_settings(db: Session, data: SettingsUpdate) -> SettingsRead:
    """Save the fields that were sent. Validation happens in the schema before this runs."""
    changes = data.model_dump(exclude_unset=True)
    for key, value in changes.items():
        stored = str(value)
        row = db.scalar(select(AppSetting).where(AppSetting.key == key))
        if row is None:
            db.add(AppSetting(key=key, value=stored))
        else:
            row.value = stored
    db.commit()
    return read_settings(db)
