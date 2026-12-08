import asyncio
import logging
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.config import settings
from app.db import engine
from app.provider_errors import is_provider_error, log_provider_error
from app.routers import (
    analytics,
    auth,
    categories,
    chat,
    documents,
    feedback,
    retrieval,
    tenant,
    users,
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


async def _warm() -> None:
    """Pay the cold-start costs at boot, not on the first user's question.

    Measured on a cold process: the TLS handshake to OpenAI took 3.3s and the first
    Neon query 2.5s (the free tier auto-suspends when idle). Both are lazy, so
    without this the first person to ask a question waits ~13s and concludes the
    thing is broken. Warmed, they wait ~2s.

    Never fatal: a warmup failure must not stop the API from starting.
    """
    start = time.monotonic()
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        logger.info("warmup: database ready in %.2fs", time.monotonic() - start)
    except Exception:
        logger.warning("warmup: database unreachable", exc_info=True)

    if settings.openai_api_key:
        start = time.monotonic()
        try:
            from app.ingest.embeddings import embed_query

            await embed_query("warmup")
            logger.info("warmup: embeddings ready in %.2fs", time.monotonic() - start)
        except Exception as exc:
            if is_provider_error(exc):
                log_provider_error(
                    logger,
                    "warmup: embeddings unavailable",
                    exc,
                    level=logging.WARNING,
                )
            else:
                logger.warning("warmup: embeddings unavailable", exc_info=True)


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Backgrounded so a slow or unreachable dependency delays readiness rather than
    # blocking the port from opening at all.
    task = asyncio.create_task(_warm())
    yield
    task.cancel()
    await engine.dispose()


app = FastAPI(
    title="Gentabo",
    description="Answers you can trace.",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(tenant.router)
app.include_router(users.router)
app.include_router(categories.router)
app.include_router(documents.router)
app.include_router(retrieval.router)
app.include_router(chat.router)
app.include_router(analytics.router)
app.include_router(feedback.router)


@app.get("/health")
async def health() -> dict[str, str]:
    async with engine.connect() as conn:
        await conn.execute(text("SELECT 1"))
    return {"status": "ok"}


# --------------------------------------------------------------------------
# Optionally serve a SPA bundle when STATIC_DIR is provided. Production frontend
# assets are hosted on Vercel, so the Dokploy API image does not include them.
# --------------------------------------------------------------------------
_static = Path(settings.static_dir)

if _static.is_dir():
    # StaticFiles raises at import time if the directory is missing, which would kill
    # the process before a single log line explains why. Say what is wrong instead.
    _assets = _static / "assets"
    if not _assets.is_dir():
        raise RuntimeError(
            f"STATIC_DIR={_static} exists but has no assets/ directory. "
            "The frontend build is incomplete -- rebuild the image."
        )

    logger.info("Serving the frontend from %s", _static.resolve())
    app.mount("/assets", StaticFiles(directory=_assets), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa(full_path: str) -> FileResponse:
        """Serve index.html for any non-API path, so client-side routes survive a reload.

        Without this, a hard refresh on /admin asks the server for /admin and gets a
        404 -- the classic single-page-app deployment bug.
        """
        # An unknown /api/... path must still 404 as JSON. Without this guard the
        # catch-all hands it index.html with a 200, and the frontend's error handling
        # tries to JSON.parse a page of HTML -- a genuinely baffling bug to chase.
        if full_path.startswith("api/"):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found.")

        candidate = _static / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(_static / "index.html")
