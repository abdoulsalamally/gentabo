from fastapi import APIRouter

from app.config import settings
from app.deps import AdminUser, CurrentUser, SessionDep
from app.generation.factory import citation_instructions, get_generator
from app.generation.prompting import GROUNDING_RULES, compose_system_prompt
from app.models import Tenant
from app.schemas import SystemPromptPreview, TenantOut, TenantUpdate

router = APIRouter(prefix="/api/tenant", tags=["tenant"])


@router.get("", response_model=TenantOut)
async def get_tenant(user: CurrentUser, session: SessionDep) -> Tenant:
    tenant = await session.get(Tenant, user.tenant_id)
    assert tenant is not None
    return tenant


@router.patch("", response_model=TenantOut)
async def update_tenant(body: TenantUpdate, admin: AdminUser, session: SessionDep) -> Tenant:
    tenant = await session.get(Tenant, admin.tenant_id)
    assert tenant is not None

    if body.name is not None:
        tenant.name = body.name.strip()
    if body.voice_prompt is not None:
        tenant.voice_prompt = body.voice_prompt.strip()
    if body.abstention_message is not None:
        tenant.abstention_message = body.abstention_message.strip()

    await session.commit()
    await session.refresh(tenant)
    return tenant


@router.get("/system-prompt", response_model=SystemPromptPreview)
async def system_prompt(admin: AdminUser, session: SessionDep) -> SystemPromptPreview:
    """Show the admin exactly what the model is told, and what they can change.

    The grounding rules are returned as read-only. An admin who could edit them could
    delete the honesty behavior without realising it -- so the UI shows them, greys
    them out, and lets the admin edit only the voice.
    """
    tenant = await session.get(Tenant, admin.tenant_id)
    assert tenant is not None

    generator = get_generator()
    return SystemPromptPreview(
        grounding_rules=GROUNDING_RULES,
        voice_prompt=tenant.voice_prompt,
        composed=compose_system_prompt(
            tenant.voice_prompt, citation_instructions=citation_instructions()
        ),
        provider=generator.name,
        model=generator.model,
        verified_citations=generator.supports_verified_citations,
        dense_floor=settings.retrieval_dense_floor,
        lexical_floor=settings.retrieval_lexical_floor,
    )
