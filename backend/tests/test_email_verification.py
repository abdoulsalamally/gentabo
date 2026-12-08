import os
import unittest
import uuid
from datetime import UTC, datetime, timedelta
from unittest.mock import patch

os.environ.setdefault("DATABASE_URL", "postgresql://test:test@localhost/test")

from fastapi import HTTPException

from app.models import EmailVerification, User
from app.routers.auth import _token_hash, login, verify_email
from app.schemas import LoginRequest, SignUpRequest, VerifyEmailRequest


class FakeResult:
    def __init__(self, value):
        self.value = value

    def scalar_one_or_none(self):
        return self.value


class FakeSession:
    def __init__(self, result=None, user=None):
        self.result = result
        self.user = user
        self.deleted = None
        self.committed = False

    async def execute(self, _statement):
        return FakeResult(self.result)

    async def get(self, _model, _key):
        return self.user

    async def delete(self, value):
        self.deleted = value

    async def commit(self):
        self.committed = True


class EmailVerificationTests(unittest.IsolatedAsyncioTestCase):
    def test_signup_schema_requires_org_and_strong_password(self):
        with self.assertRaises(ValueError):
            SignUpRequest(
                organization_name="  ",
                email="person@example.com",
                password="long-enough-password",
            )
        with self.assertRaises(ValueError):
            SignUpRequest(
                organization_name="Acme",
                email="person@example.com",
                password="short",
            )

    async def test_unverified_user_cannot_log_in(self):
        user = User(
            id=uuid.uuid4(),
            tenant_id=uuid.uuid4(),
            email="person@example.com",
            password_hash="hashed",
            email_verified=False,
            is_active=False,
        )
        session = FakeSession(result=user)
        with patch("app.routers.auth.verify_password", return_value=True):
            with self.assertRaises(HTTPException) as raised:
                await login(LoginRequest(email=user.email, password="password"), session)

        self.assertEqual(raised.exception.status_code, 403)

    async def test_expired_verification_token_is_rejected(self):
        token = "test-verification-token-value"
        verification = EmailVerification(
            user_id=uuid.uuid4(),
            token_hash=_token_hash(token),
            expires_at=datetime.now(UTC) - timedelta(seconds=1),
        )
        session = FakeSession(result=verification)

        with self.assertRaises(HTTPException) as raised:
            await verify_email(VerifyEmailRequest(token=token), session)

        self.assertEqual(raised.exception.status_code, 400)
        self.assertFalse(session.committed)

    async def test_valid_verification_activates_user_and_consumes_token(self):
        token = "test-verification-token-value"
        user_id = uuid.uuid4()
        verification = EmailVerification(
            user_id=user_id,
            token_hash=_token_hash(token),
            expires_at=datetime.now(UTC) + timedelta(hours=1),
        )
        user = User(
            id=user_id,
            tenant_id=uuid.uuid4(),
            email="person@example.com",
            password_hash="hashed",
            email_verified=False,
            is_active=False,
        )
        session = FakeSession(result=verification, user=user)

        response = await verify_email(VerifyEmailRequest(token=token), session)

        self.assertTrue(user.email_verified)
        self.assertTrue(user.is_active)
        self.assertIs(session.deleted, verification)
        self.assertTrue(session.committed)
        self.assertIn("verified", response.message.lower())


if __name__ == "__main__":
    unittest.main()
