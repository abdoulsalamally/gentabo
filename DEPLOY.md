# Deploying Gentabo

The frontend is a static Vite site on Vercel. Dokploy runs only the Python API and
document processing, keeping Node and frontend builds off the backend host.

## Before you start

Push the repository to Git and confirm `backend/.env` is not committed; it contains
your local secrets. `.gitignore` excludes it.

The API requires Postgres with pgvector. Neon works, or create a Dokploy PostgreSQL
service with the image `pgvector/pgvector:pg16` (the stock Postgres image does not
include pgvector).

## Deploy the backend to Dokploy

Create an **Application** from your Git repository and configure:

| Setting | Value |
|---|---|
| Build Type | Dockerfile |
| Dockerfile Path | `Dockerfile` |
| Base Directory | `/` (repository root) |
| Port | `8000` |

Set these environment variables in Dokploy:

```env
DATABASE_URL=postgresql://user:pass@host/db?sslmode=require
JWT_SECRET=<a new 48-byte secret>
CREDENTIAL_ENCRYPTION_KEY=<stable URL-safe base64 key; generate command below>
STORAGE_DIR=/data/storage
CORS_ORIGINS=["https://your-vercel-domain.vercel.app"]
FRONTEND_URL=https://your-vercel-domain.vercel.app
SMTP_HOST=<your SMTP host>
SMTP_PORT=587
SMTP_USERNAME=<your SMTP username>
SMTP_PASSWORD=<your SMTP password>
SMTP_FROM_EMAIL=<verified sender address>
SMTP_STARTTLS=true
SMTP_USE_SSL=false
```

Generate the encryption key once:

```bash
python -c "import secrets,base64; print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())"
```

Keep `CREDENTIAL_ENCRYPTION_KEY` in Dokploy's secret manager and never change it
without re-encrypting all saved tenant credentials. `OPENAI_API_KEY` and
`ANTHROPIC_API_KEY` may optionally be set as a shared fallback key; tenant admins can
manage their own keys in **Settings → AI provider and API keys**. OpenAI is the default
and remains required for embeddings. Adding an Anthropic key automatically switches
answers to Claude; no provider selection is needed.
Public organization signup requires SMTP email verification. Configure a verified
sender and the production `FRONTEND_URL`; use port 465 with `SMTP_USE_SSL=true` if
required by your mail provider. Do not enable both SSL and STARTTLS.

Add your production Vercel domain to `CORS_ORIGINS` exactly as shown, including
`https://` and without a trailing slash. If you also use a Vercel preview domain,
include its exact origin too. This setting is JSON syntax.

Do not set `WEB_CONCURRENCY` or uvicorn `--workers`; the entrypoint intentionally
runs one process to avoid per-worker memory duplication and Python 3.14 worker
startup failures. Document ingestion is serialized and OCR page rendering is bounded.

Attach persistent storage or uploaded originals will be lost on redeploy:

| Type | Volume name | Mount path |
|---|---|---|
| Volume Mount | `gentabo-storage` | `/data` |

Add a Dokploy domain pointing to container port `8000`, enable HTTPS, then deploy.
The container applies database migrations at startup. Visitors can create an
organization from the public sign-up page; the first account becomes its admin after
email verification. For private deployments or account recovery, seed an admin from
the container terminal:

```bash
python -m app.seed --tenant "Your Organisation" --email you@example.com
```

## Deploy the frontend to Vercel

Import the same Git repository as a Vercel project. Set **Root Directory** to `web`
and use:

| Setting | Value |
|---|---|
| Framework Preset | Vite |
| Build Command | `npm run build` |
| Output Directory | `dist` |

Add this Vercel environment variable for Production (and Preview if needed):

```env
VITE_API_URL=https://your-dokploy-api-domain.example.com
```

Use the public HTTPS origin of the Dokploy API, with no trailing slash. Redeploy
Vercel after setting or changing it; Vite embeds this value into the static bundle.
`web/vercel.json` sends client-side routes back to the SPA entry point.

After both services are deployed, open the Vercel URL, sign in with the seeded
administrator, and verify `/health` on the Dokploy API.

## Resource and deployment notes

- The Dokploy Dockerfile builds only the Python API; Vercel handles Node and Vite.
- The database pool is capped at 10 connections per API instance.
- Only one document is ingested at a time per API instance. Scanned PDFs render at
  most two OCR pages concurrently, rather than holding all rendered pages in RAM.
- Keep one uvicorn process per container. If more capacity is needed, measure first;
  additional replicas also increase the combined database connection limit.
- OCR is only used for pages without extractable text and is capped at 40 pages per
  document by default. Review `OCR_MAX_PAGES` before processing large scan batches.
- Keep the API, database, and uploaded-file volume in nearby regions. This reduces
  database round-trip time and keeps document files available after redeploys.

## Troubleshooting

**Dokploy reports Nixpacks or cannot find the Dockerfile.** Select Dockerfile build,
set the path to `Dockerfile`, and use repository root as the base directory.

**The browser reports a CORS error.** Check that `CORS_ORIGINS` contains the exact
Vercel site origin, then redeploy the backend.

**API requests return a network error.** Check that Vercel's `VITE_API_URL` is the
public HTTPS Dokploy API origin and redeploy the frontend.

**Uploads disappear after redeploy.** Mount the persistent `/data` volume in Dokploy.

## Updating

Push to Git and redeploy the affected service. API migrations run automatically on
Dokploy startup. Changes to Vercel environment variables require a new frontend build.
