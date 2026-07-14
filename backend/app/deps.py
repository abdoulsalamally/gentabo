import uuid
from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models import User
from app.repository import TenantRepo
from app.security import InvalidToken, decode_token

bearer = HTTPBearer(auto_error=False)

SessionDep = Annotated[AsyncSession, Depends(get_session)]


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    session: SessionDep,
) -> User:
    if credentials is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated.")

    try:
        payload = decode_token(credentials.credentials, expected_type="access")
    except InvalidToken as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, str(exc)) from exc

    user = await session.get(User, uuid.UUID(payload["sub"]))
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User is inactive or no longer exists.")

    # The token carries a tenant claim, but the database is the authority. If a
    # user were ever moved between tenants, a still-valid old token must not keep
    # reading the old tenant's documents.
    if str(user.tenant_id) != payload.get("tid"):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token tenant mismatch.")

    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


async def require_admin(user: CurrentUser) -> User:
    if user.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Administrator access required.")
    return user


AdminUser = Annotated[User, Depends(require_admin)]


async def get_repo(user: CurrentUser, session: SessionDep) -> TenantRepo:
    """The only supported way to reach tenant-scoped tables."""
    return TenantRepo(session, user.tenant_id)


Repo = Annotated[TenantRepo, Depends(get_repo)]
