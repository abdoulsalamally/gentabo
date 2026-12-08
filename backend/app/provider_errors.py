from __future__ import annotations

import logging

from anthropic import (
    APIConnectionError as AnthropicAPIConnectionError,
    APIStatusError as AnthropicAPIStatusError,
    AuthenticationError as AnthropicAuthenticationError,
    BadRequestError as AnthropicBadRequestError,
    InternalServerError as AnthropicInternalServerError,
    PermissionDeniedError as AnthropicPermissionDeniedError,
    RateLimitError as AnthropicRateLimitError,
)
from openai import (
    APIConnectionError as OpenAIAPIConnectionError,
    APIStatusError as OpenAIAPIStatusError,
    AuthenticationError as OpenAIAuthenticationError,
    BadRequestError as OpenAIBadRequestError,
    InternalServerError as OpenAIInternalServerError,
    PermissionDeniedError as OpenAIPermissionDeniedError,
    RateLimitError as OpenAIRateLimitError,
)

_OPENAI_ERRORS = (
    OpenAIAPIConnectionError,
    OpenAIAPIStatusError,
)
_ANTHROPIC_ERRORS = (
    AnthropicAPIConnectionError,
    AnthropicAPIStatusError,
)
_AUTH_ERRORS = (OpenAIAuthenticationError, AnthropicAuthenticationError)
_PERMISSION_ERRORS = (OpenAIPermissionDeniedError, AnthropicPermissionDeniedError)
_RATE_LIMIT_ERRORS = (OpenAIRateLimitError, AnthropicRateLimitError)
_CONNECTION_ERRORS = (OpenAIAPIConnectionError, AnthropicAPIConnectionError)
_SERVER_ERRORS = (OpenAIInternalServerError, AnthropicInternalServerError)
_BAD_REQUEST_ERRORS = (OpenAIBadRequestError, AnthropicBadRequestError)


def is_provider_error(exc: Exception) -> bool:
    return isinstance(exc, _OPENAI_ERRORS + _ANTHROPIC_ERRORS)


def provider_error_message(exc: Exception, *, provider: str | None = None) -> str:
    if isinstance(exc, _ANTHROPIC_ERRORS):
        name = "Anthropic"
    elif isinstance(exc, _OPENAI_ERRORS):
        name = "OpenAI"
    else:
        name = "Anthropic" if provider == "anthropic" else "OpenAI"

    if isinstance(exc, _AUTH_ERRORS):
        return (
            f"Your {name} API key was rejected. Check or replace it in "
            "Settings → AI provider and API keys, then try again."
        )
    if isinstance(exc, _PERMISSION_ERRORS):
        return (
            f"Your {name} account doesn’t have access to the configured model. "
            "Check model access and account permissions with your provider."
        )
    if isinstance(exc, _RATE_LIMIT_ERRORS):
        return (
            f"{name} has reached a request or usage limit. Check your provider’s "
            "usage and billing, then try again."
        )
    if isinstance(exc, _CONNECTION_ERRORS):
        return f"We couldn’t reach {name}. Check the service status and try again shortly."
    if isinstance(exc, _SERVER_ERRORS):
        return f"{name} is temporarily unavailable. Please try again shortly."
    if isinstance(exc, _BAD_REQUEST_ERRORS):
        return (
            f"{name} couldn’t accept this request. Check the configured model and "
            "provider settings."
        )
    if isinstance(exc, (OpenAIAPIStatusError, AnthropicAPIStatusError)):
        if exc.status_code >= 500:
            return f"{name} is temporarily unavailable. Please try again shortly."
        return (
            f"{name} couldn’t complete the request. Check your API key, model access, "
            "and provider settings."
        )
    return (
        "We couldn’t complete your AI request. Please try again. "
        "If the issue continues, contact your administrator."
    )


def log_provider_error(
    logger: logging.Logger,
    action: str,
    exc: Exception,
    *,
    level: int = logging.ERROR,
) -> None:
    safe_exception = RuntimeError(f"{type(exc).__name__}: provider details redacted")
    logger.log(
        level,
        "%s failed (%s)",
        action,
        type(exc).__name__,
        exc_info=(RuntimeError, safe_exception, exc.__traceback__),
    )
