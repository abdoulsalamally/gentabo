import uuid

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.config import settings
from app.deps import AdminUser, Repo
from app.retrieval.search import hybrid_search

router = APIRouter(prefix="/api/retrieval", tags=["retrieval"])


class PreviewRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2000)
    category_id: uuid.UUID | None = None


class PreviewChunk(BaseModel):
    chunk_id: uuid.UUID
    filename: str
    page_no: int | None
    content: str
    dense_sim: float
    lexical_score: float
    rrf: float


class PreviewResponse(BaseModel):
    query: str
    abstain: bool
    reason: str
    best_dense: float
    best_lexical: float
    dense_floor: float
    lexical_floor: float
    chunks: list[PreviewChunk]


@router.post("/preview", response_model=PreviewResponse)
async def preview(body: PreviewRequest, admin: AdminUser, repo: Repo) -> PreviewResponse:
    """Show exactly what retrieval would feed Claude, and whether it would abstain.

    Admin-only. This is the tuning surface: it is the difference between "the
    assistant feels off" and "recall is poor because the chunks split mid-table".
    """
    result = await hybrid_search(
        repo.session,
        tenant_id=repo.tenant_id,
        query=body.query,
        category_id=body.category_id,
    )
    return PreviewResponse(
        query=body.query,
        abstain=result.abstain,
        reason=result.reason,
        best_dense=result.best_dense,
        best_lexical=result.best_lexical,
        dense_floor=settings.retrieval_dense_floor,
        lexical_floor=settings.retrieval_lexical_floor,
        chunks=[
            PreviewChunk(
                chunk_id=c.chunk_id,
                filename=c.filename,
                page_no=c.page_no,
                content=c.content,
                dense_sim=round(c.dense_sim, 4),
                lexical_score=round(c.lexical_score, 4),
                rrf=round(c.rrf, 5),
            )
            for c in result.chunks
        ],
    )
