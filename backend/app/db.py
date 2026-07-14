from collections.abc import AsyncGenerator
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.config import settings

# libpq understands these; asyncpg does not, and raises
# `TypeError: connect() got an unexpected keyword argument 'sslmode'` if they
# survive into the DSN. Neon hands you a URL containing both, so we translate
# rather than make you hand-edit the string you copied.
_LIBPQ_ONLY_PARAMS = {"sslmode", "channel_binding"}


def normalize_database_url(raw: str) -> tuple[str, dict[str, Any]]:
    """Turn a copy-pasted Postgres URL into (asyncpg URL, connect_args)."""
    parts = urlsplit(raw)

    scheme = parts.scheme
    if scheme in ("postgres", "postgresql"):
        scheme = "postgresql+asyncpg"

    query = dict(parse_qsl(parts.query))
    connect_args: dict[str, Any] = {}

    sslmode = query.pop("sslmode", None)
    query.pop("channel_binding", None)
    if sslmode in ("require", "verify-ca", "verify-full", "prefer"):
        connect_args["ssl"] = True

    leftover = {k: v for k, v in query.items() if k not in _LIBPQ_ONLY_PARAMS}
    url = urlunsplit((scheme, parts.netloc, parts.path, urlencode(leftover), parts.fragment))
    return url, connect_args


ASYNC_URL, CONNECT_ARGS = normalize_database_url(settings.database_url)

# pool_pre_ping issues a SELECT 1 on every connection checkout. On a local database
# that is free; against a remote one it is a full round trip on every request -- and
# a chat turn checks out several connections. pool_recycle achieves the same
# protection against server-closed idle connections (Neon drops them at ~5 minutes)
# without paying a round trip each time.
engine = create_async_engine(
    ASYNC_URL,
    connect_args=CONNECT_ARGS,
    pool_pre_ping=False,
    pool_recycle=240,
    pool_size=10,
    max_overflow=10,
)

SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def get_session() -> AsyncGenerator[AsyncSession, None]:
    async with SessionLocal() as session:
        yield session
