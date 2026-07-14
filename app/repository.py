"""Tenant-scoped data access.

Multi-tenancy fails in practice when isolation is a convention -- a `WHERE
tenant_id = ...` that someone forgets on one query. Here, tenant-scoped tables
are only reachable through TenantRepo, whose constructor demands a tenant_id, so
"forgot to scope it" is not a shape the code can take. Routers get a TenantRepo
from a dependency; they never build a bare select() against a scoped table.

Postgres row-level security is the belt to this pair of braces, and worth adding
before this handles anyone else's data. It is not a substitute for the pattern.
"""

from __future__ import annotations

import uuid
from typing import TypeVar

from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Category, Chunk, Conversation, Document, User

# Every model with a tenant_id column. Adding a scoped table without adding it
# here means TenantRepo.select() will reject it -- which is the point.
SCOPED_MODELS = (User, Category, Document, Chunk, Conversation)

T = TypeVar("T")


class TenantRepo:
    def __init__(self, session: AsyncSession, tenant_id: uuid.UUID) -> None:
        self.session = session
        self.tenant_id = tenant_id

    def select(self, model: type[T]) -> Select[tuple[T]]:
        if model not in SCOPED_MODELS:
            raise TypeError(
                f"{model.__name__} is not tenant-scoped; register it in SCOPED_MODELS "
                "or query it directly."
            )
        return select(model).where(model.tenant_id == self.tenant_id)  # type: ignore[attr-defined]

    async def get(self, model: type[T], obj_id: uuid.UUID) -> T | None:
        result = await self.session.execute(self.select(model).where(model.id == obj_id))  # type: ignore[attr-defined]
        return result.scalar_one_or_none()
