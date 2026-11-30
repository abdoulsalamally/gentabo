import uuid

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

from app.deps import AdminUser, Repo
from app.models import Tenant
from app.provider_credentials import (
    credentials_for_tenant,
    missing_api_keys,
    use_provider_credentials,
)
from app.retrieval.evaluate import Case, run_eval
from app.retrieval.search import hybrid_search, result_trace

router = APIRouter(prefix="/api/retrieval", tags=["retrieval"])

MAX_EVAL_CASES = 100


class PreviewRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2000)
    category_id: uuid.UUID | None = None


@router.post("/preview")
async def preview(body: PreviewRequest, admin: AdminUser, repo: Repo) -> dict:
    """Show exactly what retrieval would feed the model, and whether it would abstain.

    Admin-only. The tuning surface: the difference between "the assistant feels off" and
    "recall is poor because the chunks split mid-table".
    """
    tenant = await repo.session.get(Tenant, repo.tenant_id)
    assert tenant is not None
    _require_embedding_key(tenant)
    with use_provider_credentials(credentials_for_tenant(tenant)):
        result = await hybrid_search(
            repo.session,
            tenant_id=repo.tenant_id,
            query=body.query,
            category_id=body.category_id,
        )
    return {"query": body.query, **result_trace(result)}


class EvalCase(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    # A filename that should be retrieved, or null when the corpus genuinely can't
    # answer -- which is how the harness measures correct refusals.
    expect: str | None = None


class EvalRequest(BaseModel):
    cases: list[EvalCase] = Field(min_length=1, max_length=MAX_EVAL_CASES)


@router.post("/evaluate")
async def evaluate(body: EvalRequest, admin: AdminUser, repo: Repo) -> dict:
    """Score retrieval against a question/answer set, and sweep the abstention floor.

    This turns "trust me, it's accurate" into a number the admin can see, measured on
    their own documents. Admin-only, and capped so a huge set can't be used to run up an
    embeddings bill.
    """
    if not body.cases:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Provide at least one case.")

    tenant = await repo.session.get(Tenant, repo.tenant_id)
    assert tenant is not None
    _require_embedding_key(tenant)
    with use_provider_credentials(credentials_for_tenant(tenant)):
        return await run_eval(
            repo.session,
            tenant_id=repo.tenant_id,
            cases=[Case(question=c.question, expect=(c.expect or None)) for c in body.cases],
            top_k=8,
        )


def _require_embedding_key(tenant: Tenant) -> None:
    if missing_api_keys(
        credentials_for_tenant(tenant), require_answer_provider=False
    ):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "Configure an OpenAI API key in Settings before running retrieval tools.",
        )
