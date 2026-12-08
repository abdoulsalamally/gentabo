# Gentabo API

FastAPI backend for Gentabo. The frontend is maintained separately in
`mayraticlabs/gentabo` and hosted on Vercel.

## Deploy to Dokploy

Create an application from this repository and configure:

- Build type: Dockerfile
- Dockerfile path: `Dockerfile`
- Base directory: repository root
- Port: `8000`
- Persistent volume: mount `/data` for uploaded files

Set `DATABASE_URL`, `JWT_SECRET`, `CREDENTIAL_ENCRYPTION_KEY`,
`CORS_ORIGINS=["https://<your-vercel-domain>"]`, and `STORAGE_DIR=/data/storage`
in Dokploy. Public signup requires `FRONTEND_URL` and SMTP configuration:
`SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, and `SMTP_FROM_EMAIL`.
For port 587, use `SMTP_STARTTLS=true` and `SMTP_USE_SSL=false`; for port 465,
use `SMTP_STARTTLS=false` and `SMTP_USE_SSL=true`.
`OPENAI_API_KEY` and `ANTHROPIC_API_KEY` are optional shared fallback keys; tenant
admins can configure their own encrypted keys in Settings. OpenAI is used by default
and remains required for embeddings. Saving an Anthropic key automatically switches
answer generation to Claude.

Generate the stable encryption key once:

```bash
python -c "import secrets,base64; print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())"
```

Do not rotate it without decrypting and re-encrypting tenant credentials first.
OpenAI must be available for embeddings even when Claude is active for answers.

Migrations run automatically on container startup. Anyone can create an organization
from the public signup page; its first user becomes the administrator after verifying
their email. For private deployments, seed an administrator with:

```bash
python -m app.seed --tenant "Your Organisation" --email you@example.com
```

Do not set multiple Uvicorn workers. The image intentionally runs one process to
limit memory usage; bound document ingestion and OCR concurrency are configured in
the application.

The API health endpoint is `/health`.

## Local development

Create a Python virtual environment, install `requirements.txt`, set the required
environment variables, run `alembic upgrade head`, then start with
`uvicorn app.main:app --reload`.
