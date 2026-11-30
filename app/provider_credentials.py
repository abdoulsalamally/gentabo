"""Encrypted tenant credentials and request-scoped provider configuration."""

from __future__ import annotations

import base64
import contextvars
import os
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Iterator, Literal

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.exceptions import InvalidTag

from app.config import settings
from app.models import Tenant

Provider = Literal["openai", "anthropic"]


@dataclass(frozen=True, slots=True)
class ProviderCredentials:
    provider: Provider
    openai_api_key: str
    anthropic_api_key: str


def missing_api_keys(
    credentials: ProviderCredentials, *, require_answer_provider: bool = True
) -> tuple[str, ...]:
    missing: list[str] = []
    if not credentials.openai_api_key:
        missing.append("OpenAI")
    if (
        require_answer_provider
        and credentials.provider == "anthropic"
        and not credentials.anthropic_api_key
    ):
        missing.append("Anthropic")
    return tuple(missing)


_current_credentials: contextvars.ContextVar[ProviderCredentials | None] = (
    contextvars.ContextVar("tenant_provider_credentials", default=None)
)
_AAD = b"gentabo-tenant-provider-credentials-v1"


def _encryption_key() -> bytes:
    encoded = settings.credential_encryption_key or os.getenv("CREDENTIAL_ENCRYPTION_KEY", "")
    if not encoded:
        raise RuntimeError(
            "CREDENTIAL_ENCRYPTION_KEY must be configured before saving tenant API keys."
        )
    try:
        key = base64.b64decode(encoded, altchars=b"-_", validate=True)
    except ValueError as exc:
        raise RuntimeError("CREDENTIAL_ENCRYPTION_KEY must be a URL-safe base64 key.") from exc
    if len(key) != 32:
        raise RuntimeError("CREDENTIAL_ENCRYPTION_KEY must decode to exactly 32 bytes.")
    return key


def encrypt_api_key(value: str) -> str:
    nonce = os.urandom(12)
    ciphertext = AESGCM(_encryption_key()).encrypt(nonce, value.encode("utf-8"), _AAD)
    return base64.urlsafe_b64encode(nonce + ciphertext).decode("ascii")


def decrypt_api_key(value: str | None) -> str | None:
    if value is None:
        return None
    try:
        payload = base64.b64decode(value.encode("ascii"), altchars=b"-_", validate=True)
        nonce, ciphertext = payload[:12], payload[12:]
        if len(nonce) != 12 or not ciphertext:
            raise ValueError("Invalid encrypted credential.")
        return AESGCM(_encryption_key()).decrypt(nonce, ciphertext, _AAD).decode("utf-8")
    except (InvalidTag, ValueError, UnicodeDecodeError) as exc:
        raise RuntimeError("Could not decrypt the tenant API key; verify the encryption key.") from exc


def credentials_for_tenant(tenant: Tenant) -> ProviderCredentials:
    provider = (tenant.llm_provider or settings.llm_provider).lower()
    if provider not in ("openai", "anthropic"):
        raise RuntimeError(f"Unknown LLM provider {provider!r}.")
    return ProviderCredentials(
        provider=provider,
        openai_api_key=decrypt_api_key(tenant.openai_api_key_encrypted)
        or settings.openai_api_key,
        anthropic_api_key=decrypt_api_key(tenant.anthropic_api_key_encrypted)
        or settings.anthropic_api_key,
    )


@contextmanager
def use_provider_credentials(credentials: ProviderCredentials) -> Iterator[None]:
    token = _current_credentials.set(credentials)
    try:
        yield
    finally:
        _current_credentials.reset(token)


def openai_api_key() -> str:
    credentials = _current_credentials.get()
    return credentials.openai_api_key if credentials else settings.openai_api_key


def anthropic_api_key() -> str:
    credentials = _current_credentials.get()
    return credentials.anthropic_api_key if credentials else settings.anthropic_api_key


def llm_provider() -> Provider:
    credentials = _current_credentials.get()
    provider = credentials.provider if credentials else settings.llm_provider
    if provider not in ("openai", "anthropic"):
        raise RuntimeError(f"Unknown LLM provider {provider!r}.")
    return provider
