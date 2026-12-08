import asyncio
import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.deps import CurrentUser, SessionDep
from app.email import EmailDeliveryError, email_delivery_configured, send_verification_email
from app.models import EmailVerification, Tenant, User
from app.schemas import (
    AuthMessage,
    ChangePasswordRequest,
    EmailRequest,
    LoginRequest,
    MeOut,
    RefreshRequest,
    SignUpRequest,
    TokenPair,
    VerifyEmailRequest,
)
from app.security import (
    InvalidToken,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])

SIGNUP_RESPONSE = (
    "If this email can be registered, a verification link will be sent. "
    "Check your inbox, or request another link."
)
RESEND_RESPONSE = "If the account is awaiting verification, a link will be sent shortly."
VERIFICATION_LIFETIME = timedelta(hours=24)
RESEND_COOLDOWN = timedelta(minutes=1)


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _new_verification(user_id: uuid.UUID) -> tuple[EmailVerification, str]:
    token = secrets.token_urlsafe(32)
    record = EmailVerification(
        user_id=user_id,
        token_hash=_token_hash(token),
        expires_at=datetime.now(UTC) + VERIFICATION_LIFETIME,
    )
    return record, token


def _issue(user: User) -> TokenPair:
    return TokenPair(
        access_token=create_access_token(
            user_id=user.id, tenant_id=user.tenant_id, role=user.role
        ),
        refresh_token=create_refresh_token(
            user_id=user.id, tenant_id=user.tenant_id, role=user.role
        ),
    )


@router.post("/login", response_model=TokenPair)
async def login(body: LoginRequest, session: SessionDep) -> TokenPair:
    result = await session.execute(select(User).where(User.email == body.email.lower()))
    user = result.scalar_one_or_none()

    # Same error and roughly the same work for "no such user" and "wrong password",
    # so the endpoint doesn't leak which emails are registered.
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password.")

    if not user.email_verified:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Verify your email before signing in. You can request a new verification link.",
        )
    if not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password.")

    return _issue(user)


@router.post("/signup", response_model=AuthMessage, status_code=status.HTTP_202_ACCEPTED)
async def signup(body: SignUpRequest, session: SessionDep) -> AuthMessage:
    if not email_delivery_configured():
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Email verification is not configured. Please try again later.",
        )

    email = str(body.email).lower()
    existing = await session.execute(select(User.id).where(User.email == email))
    if existing.scalar_one_or_none() is not None:
        return AuthMessage(message=SIGNUP_RESPONSE)

    tenant = Tenant(name=body.organization_name)
    session.add(tenant)
    try:
        await session.flush()
        user = User(
            tenant_id=tenant.id,
            email=email,
            password_hash=await asyncio.to_thread(
                hash_password, body.password.get_secret_value()
            ),
            role="admin",
            is_active=False,
            email_verified=False,
        )
        session.add(user)
        await session.flush()

        verification, token = _new_verification(user.id)
        session.add(verification)
        await session.commit()
    except IntegrityError:
        await session.rollback()
        return AuthMessage(message=SIGNUP_RESPONSE)

    try:
        await send_verification_email(email, tenant.name, token)
    except EmailDeliveryError as exc:
        verification.created_at = datetime.now(UTC) - RESEND_COOLDOWN
        await session.commit()
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Could not send the verification email. Please try again shortly.",
        ) from exc

    return AuthMessage(message=SIGNUP_RESPONSE)


@router.post(
    "/resend-verification",
    response_model=AuthMessage,
    status_code=status.HTTP_202_ACCEPTED,
)
async def resend_verification(body: EmailRequest, session: SessionDep) -> AuthMessage:
    if not email_delivery_configured():
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Email verification is not configured. Please try again later.",
        )

    result = await session.execute(
        select(User).where(User.email == str(body.email).lower())
    )
    user = result.scalar_one_or_none()
    if user is None or user.email_verified:
        return AuthMessage(message=RESEND_RESPONSE)
    tenant = await session.get(Tenant, user.tenant_id)
    if tenant is None:
        return AuthMessage(message=RESEND_RESPONSE)

    result = await session.execute(
        select(EmailVerification)
        .where(EmailVerification.user_id == user.id)
        .with_for_update()
    )
    verification = result.scalar_one_or_none()
    now = datetime.now(UTC)
    if verification is not None and verification.created_at > now - RESEND_COOLDOWN:
        return AuthMessage(message=RESEND_RESPONSE)

    new_record, token = _new_verification(user.id)
    if verification is None:
        verification = new_record
        session.add(verification)
    else:
        verification.token_hash = new_record.token_hash
        verification.expires_at = new_record.expires_at
        verification.created_at = now
    await session.commit()

    try:
        await send_verification_email(user.email, tenant.name, token)
    except EmailDeliveryError as exc:
        verification.created_at = now - RESEND_COOLDOWN
        await session.commit()
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Could not send the verification email. Please try again shortly.",
        ) from exc

    return AuthMessage(message=RESEND_RESPONSE)


@router.post("/verify-email", response_model=AuthMessage)
async def verify_email(body: VerifyEmailRequest, session: SessionDep) -> AuthMessage:
    result = await session.execute(
        select(EmailVerification)
        .where(EmailVerification.token_hash == _token_hash(body.token))
        .with_for_update()
    )
    verification = result.scalar_one_or_none()
    now = datetime.now(UTC)
    if verification is None or verification.expires_at <= now:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "This verification link is invalid or expired. Request a new one.",
        )

    user = await session.get(User, verification.user_id)
    if user is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "This verification link is invalid or expired. Request a new one.",
        )
    user.email_verified = True
    user.is_active = True
    await session.delete(verification)
    await session.commit()
    return AuthMessage(message="Email verified. You can now sign in.")


@router.post("/refresh", response_model=TokenPair)
async def refresh(body: RefreshRequest, session: SessionDep) -> TokenPair:
    try:
        payload = decode_token(body.refresh_token, expected_type="refresh")
    except InvalidToken as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, str(exc)) from exc

    user = await session.get(User, uuid.UUID(payload["sub"]))
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User is inactive or no longer exists.")

    return _issue(user)


@router.get("/me", response_model=MeOut)
async def me(user: CurrentUser, session: SessionDep) -> MeOut:
    tenant = await session.get(Tenant, user.tenant_id)
    assert tenant is not None  # FK guarantees this
    return MeOut(
        id=user.id,
        email=user.email,
        role=user.role,  # type: ignore[arg-type]
        is_active=user.is_active,
        must_change_password=user.must_change_password,
        created_at=user.created_at,
        tenant_id=tenant.id,
        tenant_name=tenant.name,
    )


@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(
    body: ChangePasswordRequest, user: CurrentUser, session: SessionDep
) -> None:
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Current password is incorrect.")

    user.password_hash = hash_password(body.new_password)
    user.must_change_password = False
    await session.commit()
