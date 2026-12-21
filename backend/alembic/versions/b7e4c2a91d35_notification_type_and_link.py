"""notification type and link

Adds the notification type (with a default for existing rows) and an optional link.
Existing notifications were all sent by hand, so they become type 'general'.

Revision ID: b7e4c2a91d35
Revises: 6f2d9c1b8a40
Create Date: 2026-12-19 00:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "b7e4c2a91d35"
down_revision: Union[str, None] = "6f2d9c1b8a40"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "notifications",
        sa.Column("type", sa.String(length=32), server_default="general", nullable=False),
    )
    op.add_column(
        "notifications",
        sa.Column("link", sa.String(length=255), nullable=True),
    )
    op.create_check_constraint(
        "ck_notifications_type_valid",
        "notifications",
        "type IN ('general', 'low_stock', 'large_order', 'failed_payment', 'account_change')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_notifications_type_valid", "notifications", type_="check")
    op.drop_column("notifications", "link")
    op.drop_column("notifications", "type")
