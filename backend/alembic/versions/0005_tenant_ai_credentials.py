"""Store encrypted per-tenant AI provider credentials.

Revision ID: 0005
Revises: 0004
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("tenants", sa.Column("llm_provider", sa.String(20), nullable=True))
    op.add_column(
        "tenants", sa.Column("openai_api_key_encrypted", sa.Text(), nullable=True)
    )
    op.add_column(
        "tenants", sa.Column("anthropic_api_key_encrypted", sa.Text(), nullable=True)
    )
    op.create_check_constraint(
        "ck_tenants_llm_provider",
        "tenants",
        "llm_provider IS NULL OR llm_provider IN ('openai', 'anthropic')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_tenants_llm_provider", "tenants", type_="check")
    op.drop_column("tenants", "anthropic_api_key_encrypted")
    op.drop_column("tenants", "openai_api_key_encrypted")
    op.drop_column("tenants", "llm_provider")
