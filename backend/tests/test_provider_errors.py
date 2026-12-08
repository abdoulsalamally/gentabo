import logging
import unittest

import httpx
import openai
from anthropic import AuthenticationError as AnthropicAuthenticationError

from app.provider_errors import (
    is_provider_error,
    log_provider_error,
    provider_error_message,
)


class ProviderErrorTests(unittest.TestCase):
    def _response(self, status_code: int, provider: str) -> httpx.Response:
        request = httpx.Request("POST", f"https://api.{provider}.com/v1/chat/completions")
        return httpx.Response(status_code, request=request)

    def test_authentication_errors_are_friendly_and_redacted(self) -> None:
        secret_fragment = "sk-live-sensitive-fragment"
        error = openai.AuthenticationError(
            f"Incorrect API key provided: {secret_fragment}",
            response=self._response(401, "openai"),
            body={"error": {"message": secret_fragment}},
        )

        message = provider_error_message(error)

        self.assertIn("OpenAI API key was rejected", message)
        self.assertIn("Settings", message)
        self.assertNotIn(secret_fragment, message)
        self.assertTrue(is_provider_error(error))

    def test_anthropic_authentication_errors_are_identified(self) -> None:
        error = AnthropicAuthenticationError(
            "Invalid x-api-key: sensitive-fragment",
            response=self._response(401, "anthropic"),
            body={"message": "sensitive-fragment"},
        )

        message = provider_error_message(error)

        self.assertIn("Anthropic API key was rejected", message)
        self.assertNotIn("sensitive-fragment", message)

    def test_unknown_errors_never_expose_exception_details(self) -> None:
        error = RuntimeError("private provider response")

        message = provider_error_message(error, provider="anthropic")

        self.assertIn("couldn’t complete your AI request", message)
        self.assertNotIn("private provider response", message)
        self.assertFalse(is_provider_error(error))

    def test_provider_logs_redact_exception_details(self) -> None:
        secret_fragment = "sk-live-sensitive-fragment"
        error = openai.AuthenticationError(
            f"Incorrect API key provided: {secret_fragment}",
            response=self._response(401, "openai"),
            body={"error": {"message": secret_fragment}},
        )

        with self.assertLogs("test.provider_errors", level="ERROR") as captured:
            log_provider_error(
                logging.getLogger("test.provider_errors"), "Generation failed", error
            )

        output = "\n".join(captured.output)
        self.assertIn("AuthenticationError: provider details redacted", output)
        self.assertNotIn(secret_fragment, output)
