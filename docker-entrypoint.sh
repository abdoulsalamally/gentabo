#!/bin/sh
set -e

# Migrations run on every boot, before the app serves a request.
#
# Alembic is idempotent -- an already-migrated database is a no-op -- so this is safe
# to repeat, and it means a deploy can never leave the code ahead of the schema. If a
# migration fails we exit non-zero and Dokploy keeps the previous container serving,
# rather than starting a broken one.
echo "==> alembic upgrade head"
alembic upgrade head

# Workers: the ingestion pipeline runs as an in-process background task, so each
# worker handles its own uploads. Two is a sane default for a small VPS; raise it
# with WEB_CONCURRENCY if you have the cores.
: "${WEB_CONCURRENCY:=2}"

echo "==> uvicorn (${WEB_CONCURRENCY} workers)"
exec uvicorn app.main:app \
    --host 0.0.0.0 \
    --port 8000 \
    --workers "${WEB_CONCURRENCY}" \
    --proxy-headers \
    --forwarded-allow-ips='*'
