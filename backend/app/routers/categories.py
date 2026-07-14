import uuid

from fastapi import APIRouter, HTTPException, status
from sqlalchemy.exc import IntegrityError

from app.deps import AdminUser, CurrentUser, Repo
from app.models import Category
from app.schemas import CategoryCreate, CategoryOut

router = APIRouter(prefix="/api/categories", tags=["categories"])


@router.get("", response_model=list[CategoryOut])
async def list_categories(user: CurrentUser, repo: Repo) -> list[Category]:
    result = await repo.session.execute(repo.select(Category).order_by(Category.name))
    return list(result.scalars())


@router.post("", response_model=CategoryOut, status_code=status.HTTP_201_CREATED)
async def create_category(body: CategoryCreate, admin: AdminUser, repo: Repo) -> Category:
    category = Category(tenant_id=repo.tenant_id, name=body.name.strip())
    repo.session.add(category)
    try:
        await repo.session.commit()
    except IntegrityError as exc:
        await repo.session.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT, "A category with that name already exists."
        ) from exc
    await repo.session.refresh(category)
    return category


@router.delete("/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_category(category_id: uuid.UUID, admin: AdminUser, repo: Repo) -> None:
    # Documents reference categories with ON DELETE SET NULL, so removing a
    # category uncategorizes its documents rather than destroying them.
    category = await repo.get(Category, category_id)
    if category is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Category not found.")
    await repo.session.delete(category)
    await repo.session.commit()
