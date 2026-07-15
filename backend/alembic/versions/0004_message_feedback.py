"""Per-message thumbs feedback.

A nullable `rating` on the message itself, not a join table: an answer is rated at most
once, by the person who received it, so there is nothing to normalise out. null = not
rated.

Revision ID: 0004
Revises: 0003
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("messages", sa.Column("rating", sa.String(4), nullable=True))
    op.create_check_constraint(
        "ck_messages_rating", "messages", "rating IN ('up', 'down')"
    )


def downgrade() -> None:
    op.drop_constraint("ck_messages_rating", "messages", type_="check")
    op.drop_column("messages", "rating")
