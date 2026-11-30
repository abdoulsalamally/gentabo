import os
import uuid
import unittest

os.environ.setdefault("DATABASE_URL", "postgresql://test:test@localhost/test")

from app.config import settings
from app.models import Tenant
from app.provider_credentials import (
    ProviderCredentials,
    anthropic_api_key,
    credentials_for_tenant,
    decrypt_api_key,
    encrypt_api_key,
    llm_provider,
    missing_api_keys,
    openai_api_key,
    use_provider_credentials,
)
from app.schemas import TenantAISettingsOut


class ProviderCredentialTests(unittest.TestCase):
    def setUp(self) -> None:
        self.previous_key = settings.credential_encryption_key
        settings.credential_encryption_key = (
            "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY="
        )

    def tearDown(self) -> None:
        settings.credential_encryption_key = self.previous_key

    def test_api_keys_are_encrypted_and_tenant_scoped(self) -> None:
        first = Tenant(id=uuid.uuid4(), name="First", llm_provider="anthropic")
        second = Tenant(id=uuid.uuid4(), name="Second", llm_provider="openai")
        first.openai_api_key_encrypted = encrypt_api_key("first-openai")
        first.anthropic_api_key_encrypted = encrypt_api_key("first-anthropic")
        second.openai_api_key_encrypted = encrypt_api_key("second-openai")

        self.assertNotIn("first-openai", first.openai_api_key_encrypted)
        self.assertEqual(decrypt_api_key(first.openai_api_key_encrypted), "first-openai")

        with use_provider_credentials(credentials_for_tenant(first)):
            self.assertEqual(openai_api_key(), "first-openai")
            self.assertEqual(anthropic_api_key(), "first-anthropic")
            self.assertEqual(llm_provider(), "anthropic")

        with use_provider_credentials(credentials_for_tenant(second)):
            self.assertEqual(openai_api_key(), "second-openai")
            self.assertEqual(llm_provider(), "openai")

    def test_settings_response_exposes_only_key_presence(self) -> None:
        result = TenantAISettingsOut(
            provider="openai",
            openai_api_key_configured=True,
            anthropic_api_key_configured=False,
            openai_api_key_saved=True,
            anthropic_api_key_saved=False,
        ).model_dump_json()

        self.assertNotIn("api-key-secret", result)
        self.assertIn('"openai_api_key_configured":true', result)

    def test_readiness_requires_openai_and_selected_answer_provider(self) -> None:
        self.assertEqual(
            missing_api_keys(ProviderCredentials("openai", "", "")),
            ("OpenAI",),
        )
        self.assertEqual(
            missing_api_keys(ProviderCredentials("anthropic", "openai-key", "")),
            ("Anthropic",),
        )
        self.assertEqual(
            missing_api_keys(ProviderCredentials("anthropic", "openai-key", "anthropic-key")),
            (),
        )

    def test_document_work_only_requires_openai_embedding_key(self) -> None:
        self.assertEqual(
            missing_api_keys(
                ProviderCredentials("anthropic", "openai-key", ""),
                require_answer_provider=False,
            ),
            (),
        )
        self.assertEqual(
            missing_api_keys(
                ProviderCredentials("openai", "", ""),
                require_answer_provider=False,
            ),
            ("OpenAI",),
        )


if __name__ == "__main__":
    unittest.main()
