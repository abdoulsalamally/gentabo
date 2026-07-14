import uuid

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.deps import AdminUser, Repo, SessionDep
from app.models import User
from app.schemas import CreateUserRequest, CreateUserResponse, UserOut
from app.security import generate_temp_password, hash_password

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("", response_model=list[UserOut])
async def list_users(admin: AdminUser, repo: Repo) -> list[User]:
    result = await repo.session.execute(repo.select(User).order_by(User.created_at))
    return list(result.scalars())


@router.post("", response_model=CreateUserResponse, status_code=status.HTTP_201_CREATED)
async def create_user(
    body: CreateUserRequest, admin: AdminUser, session: SessionDep
) -> CreateUserResponse:
    email = body.email.lower()

    # Email is globally unique so that login needs only an email and password --
    # no tenant picker on the login screen.
    existing = await session.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "That email is already registered.")

    temp_password = generate_temp_password()
    user = User(
        tenant_id=admin.tenant_id,
        email=email,
        password_hash=hash_password(temp_password),
        role=body.role,
        must_change_password=True,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)

    return CreateUserResponse(user=UserOut.model_validate(user), temporary_password=temp_password)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(user_id: uuid.UUID, admin: AdminUser, repo: Repo) -> None:
    if user_id == admin.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You cannot remove your own account.")

    # repo.get() is tenant-scoped, so an admin cannot delete a user in another tenant.
    user = await repo.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found.")

    if user.role == "admin":
        remaining = await repo.session.execute(
            repo.select(User).where(User.role == "admin", User.is_active.is_(True))
        )
        if len(list(remaining.scalars())) <= 1:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "This is the last administrator; promote another user first.",
            )

    await repo.session.delete(user)
    await repo.session.commit()
