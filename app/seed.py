"""Bootstrap a tenant and its administrator from the command line.

Self-service signup is available in the frontend. This remains useful for private
deployments, pre-creating tenants, or recovering an administrator account:

    docker compose exec api python -m app.seed --tenant "Acme" --email me@acme.com
"""

import argparse
import asyncio

from sqlalchemy import select

from app.db import SessionLocal
from app.models import Tenant, User
from app.security import generate_temp_password, hash_password


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--tenant", required=True, help="Tenant (organization) name.")
    parser.add_argument("--email", required=True, help="Administrator email.")
    parser.add_argument("--password", help="Omit to generate one.")
    args = parser.parse_args()

    email = args.email.lower()
    password = args.password or generate_temp_password()

    async with SessionLocal() as session:
        existing = await session.execute(select(User).where(User.email == email))
        if existing.scalar_one_or_none() is not None:
            raise SystemExit(f"{email} already exists.")

        tenant = Tenant(name=args.tenant)
        session.add(tenant)
        await session.flush()

        session.add(
            User(
                tenant_id=tenant.id,
                email=email,
                password_hash=hash_password(password),
                role="admin",
                must_change_password=args.password is None,
            )
        )
        await session.commit()

    print(f"Tenant:   {args.tenant}")
    print(f"Admin:    {email}")
    print(f"Password: {password}")
    if args.password is None:
        print("\nThis password was generated and is shown once. Change it after logging in.")


if __name__ == "__main__":
    asyncio.run(main())
