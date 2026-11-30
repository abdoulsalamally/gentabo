from fastapi import APIRouter, HTTPException, status

from app.config import settings
from app.deps import AdminUser, CurrentUser, SessionDep
from app.generation.factory import citation_instructions, get_generator
from app.generation.prompting import GROUNDING_RULES, compose_system_prompt
from app.models import Tenant
from app.provider_credentials import (
    ProviderCredentials,
    credentials_for_tenant,
    encrypt_api_key,
    missing_api_keys,
    use_provider_credentials,
)
from app.schemas import (
    TenantAIReadinessOut,
    SystemPromptPreview,
    TenantAISettingsOut,
    TenantAISettingsUpdate,
    TenantOut,
    TenantUpdate,
)

router = APIRouter(prefix="/api/tenant", tags=["tenant"])


def _readiness(credentials: ProviderCredentials) -> TenantAIReadinessOut:
    missing = missing_api_keys(credentials)
    return TenantAIReadinessOut(
        provider=credentials.provider,
        openai_api_key_configured=bool(credentials.openai_api_key),
        anthropic_api_key_configured=bool(credentials.anthropic_api_key),
        ready=not missing,
    )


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


@router.get("/ai-readiness", response_model=TenantAIReadinessOut)
async def get_ai_readiness(user: CurrentUser, session: SessionDep) -> TenantAIReadinessOut:
    tenant = await session.get(Tenant, user.tenant_id)
    assert tenant is not None
    return _readiness(credentials_for_tenant(tenant))


@router.get("/ai-settings", response_model=TenantAISettingsOut)
async def get_ai_settings(admin: AdminUser, session: SessionDep) -> TenantAISettingsOut:
    tenant = await session.get(Tenant, admin.tenant_id)
    assert tenant is not None
    credentials = credentials_for_tenant(tenant)
    return TenantAISettingsOut(
        provider=credentials.provider,
        openai_api_key_configured=bool(credentials.openai_api_key),
        anthropic_api_key_configured=bool(credentials.anthropic_api_key),
        openai_api_key_saved=tenant.openai_api_key_encrypted is not None,
        anthropic_api_key_saved=tenant.anthropic_api_key_encrypted is not None,
    )


@router.patch("/ai-settings", response_model=TenantAISettingsOut)
async def update_ai_settings(
    body: TenantAISettingsUpdate, admin: AdminUser, session: SessionDep
) -> TenantAISettingsOut:
    tenant = await session.get(Tenant, admin.tenant_id)
    assert tenant is not None

    encrypted_openai_key = None
    encrypted_anthropic_key = None
    try:
        if body.openai_api_key is not None:
            encrypted_openai_key = encrypt_api_key(body.openai_api_key.get_secret_value())
        if body.anthropic_api_key is not None:
            encrypted_anthropic_key = encrypt_api_key(body.anthropic_api_key.get_secret_value())
    except RuntimeError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc)) from exc

    if body.clear_openai_api_key:
        tenant.openai_api_key_encrypted = None
    elif encrypted_openai_key is not None:
        tenant.openai_api_key_encrypted = encrypted_openai_key

    if body.clear_anthropic_api_key:
        tenant.anthropic_api_key_encrypted = None
    elif encrypted_anthropic_key is not None:
        tenant.anthropic_api_key_encrypted = encrypted_anthropic_key

    credentials = credentials_for_tenant(tenant)
    tenant.llm_provider = credentials.provider
    missing = missing_api_keys(credentials)
    if missing:
        missing_labels = " and ".join(f"{key} API key" for key in missing)
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            f"Configure the {missing_labels} before using AI features.",
        )

    await session.commit()
    await session.refresh(tenant)
    credentials = credentials_for_tenant(tenant)
    return TenantAISettingsOut(
        provider=credentials.provider,
        openai_api_key_configured=bool(credentials.openai_api_key),
        anthropic_api_key_configured=bool(credentials.anthropic_api_key),
        openai_api_key_saved=tenant.openai_api_key_encrypted is not None,
        anthropic_api_key_saved=tenant.anthropic_api_key_encrypted is not None,
    )


@router.get("/system-prompt", response_model=SystemPromptPreview)
async def system_prompt(admin: AdminUser, session: SessionDep) -> SystemPromptPreview:
    """Show the admin exactly what the model is told, and what they can change.

    The grounding rules are returned as read-only. An admin who could edit them could
    delete the honesty behavior without realising it -- so the UI shows them, greys
    them out, and lets the admin edit only the voice.
    """
    tenant = await session.get(Tenant, admin.tenant_id)
    assert tenant is not None

    with use_provider_credentials(credentials_for_tenant(tenant)):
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
