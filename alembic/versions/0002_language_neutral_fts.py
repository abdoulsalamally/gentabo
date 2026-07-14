"""Language-neutral full-text search.

The tsvector was built with Postgres's 'english' configuration, which applies
English stemming and an English stopword list. On a French document that is not
merely suboptimal, it is broken: searching the corpus for "certifications qualite"
matched 0 chunks under 'english' and 1 under 'french'. The lexical half of hybrid
retrieval was contributing nothing, leaving abstention to rest entirely on the
dense arm.

Rather than pick a language -- the corpus is mixed, and a tenant can upload anything
-- we use the 'simple' configuration, which tokenizes without stemming or stopwords,
combined with unaccent so that "qualite" matches "qualité". This works in every
language, at the cost of English stemming (so "policies" no longer matches "policy").
That is an acceptable trade: the dense arm already handles morphology and synonymy,
while the lexical arm exists to catch EXACT tokens -- product codes, calibres,
surnames, "HASS", "Cat. I" -- which is precisely where stemming is irrelevant.

unaccent() is STABLE, not IMMUTABLE, so Postgres refuses it in a generated column.
The wrapper below pins the dictionary explicitly, which makes it safely immutable.

Revision ID: 0002
Revises: 0001
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TSV_EXPRESSION = "to_tsvector('simple', immutable_unaccent(content))"


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS unaccent")
    op.execute(
        """
        CREATE OR REPLACE FUNCTION immutable_unaccent(text)
        RETURNS text
        LANGUAGE sql
        IMMUTABLE STRICT PARALLEL SAFE
        AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;
        """
    )

    op.drop_index("ix_chunks_tsv", table_name="chunks")
    op.drop_column("chunks", "tsv")
    op.add_column(
        "chunks",
        sa.Column(
            "tsv",
            postgresql.TSVECTOR(),
            sa.Computed(TSV_EXPRESSION, persisted=True),
            nullable=True,
        ),
    )
    op.create_index("ix_chunks_tsv", "chunks", ["tsv"], postgresql_using="gin")


def downgrade() -> None:
    op.drop_index("ix_chunks_tsv", table_name="chunks")
    op.drop_column("chunks", "tsv")
    op.add_column(
        "chunks",
        sa.Column(
            "tsv",
            postgresql.TSVECTOR(),
            sa.Computed("to_tsvector('english', content)", persisted=True),
            nullable=True,
        ),
    )
    op.create_index("ix_chunks_tsv", "chunks", ["tsv"], postgresql_using="gin")
    op.execute("DROP FUNCTION IF EXISTS immutable_unaccent(text)")
