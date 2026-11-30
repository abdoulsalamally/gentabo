"""SMTP delivery for email verification links."""

from __future__ import annotations

import asyncio
import smtplib
from email.message import EmailMessage
from urllib.parse import urlencode

from app.config import settings


class EmailDeliveryError(Exception):
    pass


def email_delivery_configured() -> bool:
    return bool(settings.smtp_host and settings.smtp_from_email and settings.frontend_url)


def _send_sync(recipient: str, organization: str, token: str) -> None:
    if not email_delivery_configured():
        raise EmailDeliveryError(
            "Email verification is not configured. Set SMTP_HOST, SMTP_FROM_EMAIL, and FRONTEND_URL."
        )

    query = urlencode({"token": token})
    verify_url = f"{settings.frontend_url.rstrip('/')}/verify-email?{query}"
    message = EmailMessage()
    message["Subject"] = "Verify your Gentabo account"
    message["From"] = settings.smtp_from_email
    message["To"] = recipient
    message.set_content(
        f"Welcome to Gentabo.\n\n"
        f"Verify your email to activate the administrator account for "
        f"{organization}:\n{verify_url}\n\n"
        "This link expires in 24 hours. If you did not sign up, you can ignore this email."
    )

    try:
        if settings.smtp_use_ssl:
            with smtplib.SMTP_SSL(
                settings.smtp_host, settings.smtp_port, timeout=15
            ) as server:
                if settings.smtp_username:
                    server.login(settings.smtp_username, settings.smtp_password)
                server.send_message(message)
        else:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as server:
                if settings.smtp_starttls:
                    server.starttls()
                if settings.smtp_username:
                    server.login(settings.smtp_username, settings.smtp_password)
                server.send_message(message)
    except (OSError, smtplib.SMTPException) as exc:
        raise EmailDeliveryError("Could not send the verification email.") from exc


async def send_verification_email(recipient: str, organization: str, token: str) -> None:
    await asyncio.to_thread(_send_sync, recipient, organization, token)
