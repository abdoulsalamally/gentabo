import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr, field_validator


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=72)


class SignUpRequest(BaseModel):
    organization_name: str = Field(min_length=1, max_length=200)
    email: EmailStr
    password: SecretStr = Field(min_length=10, max_length=72)

    @field_validator("organization_name")
    @classmethod
    def strip_organization_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Organization name cannot be blank.")
        return value

    @field_validator("password")
    @classmethod
    def validate_password_bytes(cls, value: SecretStr) -> SecretStr:
        if len(value.get_secret_value().encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 UTF-8 bytes.")
        return value


class EmailRequest(BaseModel):
    email: EmailStr


class VerifyEmailRequest(BaseModel):
    token: str = Field(min_length=20, max_length=200)


class AuthMessage(BaseModel):
    message: str


class RefreshRequest(BaseModel):
    refresh_token: str


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=72)
    new_password: str = Field(min_length=10, max_length=72)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    role: Literal["admin", "member"]
    is_active: bool
    must_change_password: bool
    created_at: datetime


class MeOut(UserOut):
    tenant_id: uuid.UUID
    tenant_name: str


class CreateUserRequest(BaseModel):
    email: EmailStr
    role: Literal["admin", "member"] = "member"


class CreateUserResponse(BaseModel):
    user: UserOut
    # Shown exactly once, at creation. We never store or re-display it.
    temporary_password: str


class TenantOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    voice_prompt: str
    abstention_message: str


class TenantUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    # The admin's half of the system prompt: tone, persona, style. The grounding and
    # citation rules are composed in code and cannot be edited away from here.
    voice_prompt: str | None = Field(default=None, max_length=20000)
    abstention_message: str | None = Field(default=None, min_length=1, max_length=2000)


class TenantAISettingsOut(BaseModel):
    provider: Literal["openai", "anthropic"]
    openai_api_key_configured: bool
    anthropic_api_key_configured: bool
    openai_api_key_saved: bool
    anthropic_api_key_saved: bool


class TenantAIReadinessOut(BaseModel):
    provider: Literal["openai", "anthropic"]
    openai_api_key_configured: bool
    anthropic_api_key_configured: bool
    ready: bool


class TenantAISettingsUpdate(BaseModel):
    provider: Literal["openai", "anthropic"]
    openai_api_key: SecretStr | None = Field(default=None, min_length=1, max_length=500)
    anthropic_api_key: SecretStr | None = Field(default=None, min_length=1, max_length=500)
    clear_openai_api_key: bool = False
    clear_anthropic_api_key: bool = False

    @field_validator("openai_api_key", "anthropic_api_key")
    @classmethod
    def strip_api_key(cls, value: SecretStr | None) -> SecretStr | None:
        if value is None:
            return None
        normalized = value.get_secret_value().strip()
        if not normalized:
            raise ValueError("API keys cannot be blank.")
        return SecretStr(normalized)


class SystemPromptPreview(BaseModel):
    grounding_rules: str  # read-only: shown so the admin can see it, not edit it
    voice_prompt: str
    composed: str
    provider: str
    model: str
    verified_citations: bool
    dense_floor: float
    lexical_floor: float


class CategoryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    created_at: datetime


class ConversationCreate(BaseModel):
    title: str | None = Field(default=None, max_length=300)
    category_id: uuid.UUID | None = None


class ConversationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    category_id: uuid.UUID | None
    created_at: datetime


class CitationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    document_id: uuid.UUID | None
    source_filename: str
    page_no: int | None
    cited_text: str
    start_char: int | None
    end_char: int | None


class MessageOut(BaseModel):
    id: uuid.UUID
    role: Literal["user", "assistant"]
    content: str
    abstained: bool
    rating: Literal["up", "down"] | None = None
    created_at: datetime
    citations: list[CitationOut] = []


class FeedbackRequest(BaseModel):
    rating: Literal["up", "down"] | None = None  # None clears the rating


class ConversationDetail(ConversationOut):
    messages: list[MessageOut]


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=4000)


class PassageOut(BaseModel):
    """One indexed chunk — what the assistant is actually given, verbatim."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    ordinal: int
    page_no: int | None
    token_count: int
    content: str


class DocumentUpdate(BaseModel):
    # None means "uncategorized" -- an explicit choice, not a missing field.
    category_id: uuid.UUID | None = None


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    filename: str
    mime: str
    size_bytes: int
    page_count: int | None
    chunk_count: int
    status: Literal["pending", "processing", "ready", "failed"]
    error: str | None
    category_id: uuid.UUID | None
    category_name: str | None
    created_at: datetime
