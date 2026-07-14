#!/bin/sh
set -e

# Migrations run on every boot, before the app serves a request.
#
# Alembic is idempotent -- an already-migrated database is a no-op -- so this is safe
# to repeat, and it means a deploy can never leave the code ahead of the schema. If a
# migration fails we exit non-zero and the platform keeps the previous container
# serving, rather than starting a broken one.
echo "==> alembic upgrade head"
alembic upgrade head

# ---------------------------------------------------------------------------
# ONE uvicorn process, deliberately.
#
# `uvicorn --workers N` spawns workers through multiprocessing. Python 3.14 changed
# the default start method on Linux from `fork` to `forkserver`, and uvicorn's
# multi-process supervisor does not survive that: every worker dies instantly, with
# no traceback, and the parent sits there restarting them forever. The container looks
# healthy from the outside and the proxy returns 502 -- which is exactly what happened.
#
# A single asyncio process is the right shape for this app anyway. It is I/O-bound
# almost end to end (Postgres, OpenAI, OCR), so extra processes buy little; and each
# one loads its own copy of PyMuPDF, tiktoken and the SDKs, which is real memory on a
# small VPS. To scale, add container REPLICAS in Dokploy rather than workers here --
# the platform's load balancer is better at it, and each replica stays crash-isolated.
# ---------------------------------------------------------------------------
echo "==> uvicorn (single process; scale with replicas, not workers)"
exec uvicorn app.main:app \
    --host 0.0.0.0 \
    --port 8000 \
    --proxy-headers \
    --forwarded-allow-ips='*'
