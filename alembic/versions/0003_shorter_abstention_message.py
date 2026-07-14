"""Shorten the default abstention message.

Only rewrites tenants still carrying the old default -- an admin who has customised
their wording must keep it. That is the whole point of the field being editable.

Revision ID: 0003
Revises: 0002
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD = (
    "I don't have that in my knowledge base. I can only answer from the documents "
    "that have been uploaded here, and I couldn't find anything relevant to that question."
)
NEW = "I couldn't find that in your documents."


def upgrade() -> None:
    op.execute(
        sa.text("UPDATE tenants SET abstention_message = :new WHERE abstention_message = :old")
        .bindparams(new=NEW, old=OLD)
    )


def downgrade() -> None:
    op.execute(
        sa.text("UPDATE tenants SET abstention_message = :old WHERE abstention_message = :new")
        .bindparams(new=NEW, old=OLD)
    )
