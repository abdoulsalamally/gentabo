# Deploying Gentabo to Dokploy

One Docker image contains everything: the React bundle is built and then served by
FastAPI itself. So this is **a single Dokploy Application**, one domain, one
certificate, and no CORS to configure.

## Before you start

**1. Push the repo to Git.** Dokploy deploys from a Git provider, and this project is
not yet a repository:

```bash
git init
git add .
git commit -m "Gentabo"
git branch -M main
git remote add origin git@github.com:you/gentabo.git
git push -u origin main
```

`.gitignore` already excludes `backend/.env`, `storage/` and `node_modules/`. **Check
that `backend/.env` is not in the commit** — it holds your OpenAI key.

**2. Decide where Postgres lives.** You are on Neon today, which works fine from a
VPS. If you would rather keep the database on the same box, create a Dokploy
**Database → PostgreSQL** service using the image `pgvector/pgvector:pg16` — the
stock `postgres` image has no pgvector and migration `0001` will fail on
`CREATE EXTENSION vector`.

## Create the application

In Dokploy: **Project → Create Service → Application**.

| Setting | Value |
|---|---|
| Source | Your Git repo, branch `main` |
| Build Type | **Dockerfile** |
| Dockerfile Path | `Dockerfile` (repo root — it needs both `backend/` and `web/`) |
| Port | `8000` |

## Environment variables

Set these under **Environment**:

```env
DATABASE_URL=postgresql://user:pass@host/db?sslmode=require
JWT_SECRET=<a new 48-byte secret, NOT the local one>
OPENAI_API_KEY=sk-...

LLM_PROVIDER=openai
OPENAI_GENERATION_MODEL=gpt-4o

# Set only if you also want Claude's verified citations
# LLM_PROVIDER=anthropic
# ANTHROPIC_API_KEY=sk-ant-...

STORAGE_DIR=/data/storage
```

> **Do not set `WEB_CONCURRENCY` / uvicorn `--workers`.** The image runs a single
> uvicorn process on purpose — see *Scaling* below.

Generate a fresh secret — do not reuse the development one:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

`CORS_ORIGINS` is **not needed**: the frontend is served from the same origin as the
API. (If you ever split them, note that it is parsed as JSON:
`CORS_ORIGINS=["https://app.example.com"]`.)

## The volume — do not skip this

Uploaded originals are written to disk. **Without a persistent volume they are deleted
on every redeploy**, and although the chunks survive in Postgres (so search keeps
working), "Retry" on a failed document breaks and you can never re-chunk an existing
file. It fails quietly and much later, which is the worst kind of failure.

**Advanced → Volumes → Add:**

| Type | Volume name | Mount path |
|---|---|---|
| Volume Mount | `gentabo-storage` | `/data` |

That matches `STORAGE_DIR=/data/storage`, which the image already creates and chowns
to the app user.

## Domain

**Domains → Add:** your hostname, container port `8000`, HTTPS on, certificate
Let's Encrypt. Dokploy's Traefik terminates TLS and proxies through; the app runs
uvicorn with `--proxy-headers` so it sees the real scheme and client IP.

Streaming works through Traefik without extra configuration — it does not buffer
responses, and the chat endpoint already sends `X-Accel-Buffering: no` for the proxies
that do.

## Deploy, then create the first admin

Hit **Deploy**. The container runs `alembic upgrade head` before serving anything, so
the schema is created on first boot. If a migration fails the container exits and
Dokploy keeps the previous one running.

There is no self-signup by design, so seed the first tenant and administrator once,
from the container terminal (Dokploy gives you one under the service):

```bash
python -m app.seed --tenant "Your Organisation" --email you@example.com
```

It prints a one-time password. Sign in, change it, and you're live.

## After it's up

**Tune the abstention floor against your real corpus.** The current value is measured
on a small test set. Once your documents are loaded, build an eval set and re-run the
sweep — see the "Tuning retrieval" section in the README. This is the single highest-
value thing you can do post-launch.

**Watch the OCR bill.** OCR only runs on pages with no text layer, but a large batch of
scanned uploads costs real money. `OCR_MAX_PAGES` (default 40) caps any single
document.

**Move Postgres closer.** If you are still on Neon `us-east-1` and your VPS is in
Europe, every database round trip costs ~400ms and a chat turn makes several. A Neon
project in the same region as the VPS — or Postgres on the VPS itself — is the biggest
latency win available.

## Scaling

Add **replicas** in Dokploy (Advanced → Replicas). Do **not** add uvicorn workers.

Two reasons. First, Python 3.14 changed the default multiprocessing start method on
Linux from `fork` to `forkserver`, and uvicorn's multi-worker supervisor does not
survive it — every worker dies instantly with no traceback and the proxy returns 502
(see Troubleshooting). Second, this app is I/O-bound almost end to end (Postgres,
OpenAI, OCR), so a single asyncio process already handles concurrency well, while each
extra worker loads its own copy of PyMuPDF, tiktoken and the SDKs — real memory on a
small VPS.

Replicas give you the same throughput with crash isolation and a real load balancer in
front.

## Troubleshooting

**"No start command could be found" / Nixpacks in the build log.**
Dokploy is ignoring the Dockerfile. Set **Build Type → Dockerfile**, **Docker File →
`Dockerfile`**, and make sure **Base Directory is `/`**, not `/backend` — the build is
multi-stage and needs both `web/` and `backend/` in its context.

**502 Bad Gateway, and the logs show `Child process [40] died` on repeat.**
Uvicorn was started with `--workers`. Remove it (the current entrypoint does not use
it) and redeploy. The workers die silently in the multiprocessing supervisor, before
any application code runs — which is why there is no traceback to find.

**502 with a real traceback in the logs.**
That is the app failing to start. The single-process entrypoint prints it in full;
read the last exception. Most often it is a missing environment variable.

**Uploads disappear after a redeploy.**
The `/data` volume is not mounted. See *The volume* above.

## Updating

Push to `main` and hit Redeploy (or enable Auto Deploy for a webhook on push).
Migrations run automatically. The volume, and therefore your documents, survive.
