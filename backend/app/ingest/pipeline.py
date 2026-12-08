import asyncio
import logging
import uuid
from pathlib import Path

from sqlalchemy import delete

from app.db import SessionLocal
from app.ingest.chunker import chunk_blocks
from app.ingest.embeddings import embed_texts
from app.ingest.extract import Block, extract
from app.ingest.ocr import ocr_image, ocr_pdf_pages
from app.models import Chunk, Document, Tenant
from app.provider_credentials import credentials_for_tenant, use_provider_credentials
from app.provider_errors import (
    is_provider_error,
    log_provider_error,
    provider_error_message,
)

logger = logging.getLogger(__name__)
_ingestion_semaphore = asyncio.Semaphore(1)


async def ingest_document(document_id: uuid.UUID) -> None:
    async with _ingestion_semaphore:
        async with SessionLocal() as session:
            doc = await session.get(Document, document_id)
            if doc is None:
                logger.error("Document %s vanished before ingestion", document_id)
                return
            tenant = await session.get(Tenant, doc.tenant_id)
            if tenant is None:
                raise RuntimeError(f"Tenant {doc.tenant_id} for document {document_id} is missing.")
            credentials = credentials_for_tenant(tenant)

        with use_provider_credentials(credentials):
            await _ingest_document(document_id)


async def _ingest_document(document_id: uuid.UUID) -> None:
    """Parse, OCR if needed, chunk, embed and store a document.

    Runs as a background task, so it owns its own session -- the request's session is
    already closed by the time this executes. Every failure is captured onto the
    document row rather than raised: a background task that raises into the void leaves
    the document stuck at 'processing' forever with no explanation, which is the worst
    possible outcome for an admin trying to work out why an upload failed.
    """
    async with SessionLocal() as session:
        doc = await session.get(Document, document_id)
        if doc is None:
            logger.error("Document %s vanished before ingestion", document_id)
            return

        doc.status = "processing"
        doc.error = None
        await session.commit()

        try:
            path = Path(doc.storage_path)
            result = extract(path, doc.filename)
            blocks: list[Block] = list(result.blocks)

            # --- OCR fallback ---------------------------------------------------
            # Only for pages that produced nothing. A born-digital PDF never gets here,
            # so the common case pays nothing.
            if result.needs_image_ocr:
                text = await ocr_image(path)
                if text:
                    blocks.append(Block(text=text))

            elif result.ocr_pages:
                logger.info(
                    "%s: %d page(s) have no text layer; running OCR",
                    doc.filename,
                    len(result.ocr_pages),
                )
                transcribed = await ocr_pdf_pages(path, result.ocr_pages)
                blocks.extend(
                    Block(text=text, page_no=page_no)
                    for page_no, text in transcribed.items()
                )
                # Pages arrive out of order once OCR fills the gaps; restore document
                # order so chunk ordinals and citations line up with the real file.
                blocks.sort(key=lambda b: (b.page_no is None, b.page_no or 0))

            if not blocks:
                raise ValueError(
                    "No text could be read from this file, even with OCR. It may be "
                    "blank, corrupt, or an image with no legible text."
                )

            chunks = chunk_blocks(blocks)
            if not chunks:
                raise ValueError("Document produced no usable chunks.")

            vectors = await embed_texts([c.content for c in chunks])
            if len(vectors) != len(chunks):
                raise RuntimeError(
                    f"Embedding count ({len(vectors)}) does not match chunk count ({len(chunks)})."
                )

            # Re-ingesting replaces cleanly rather than duplicating.
            await session.execute(delete(Chunk).where(Chunk.document_id == doc.id))

            session.add_all(
                [
                    Chunk(
                        tenant_id=doc.tenant_id,
                        document_id=doc.id,
                        ordinal=i,
                        content=chunk.content,
                        page_no=chunk.page_no,
                        token_count=chunk.token_count,
                        embedding=vector,
                    )
                    for i, (chunk, vector) in enumerate(zip(chunks, vectors, strict=True))
                ]
            )

            doc.page_count = result.page_count
            doc.chunk_count = len(chunks)
            doc.status = "ready"
            await session.commit()
            logger.info("Ingested %s: %d chunks", doc.filename, len(chunks))

        except Exception as exc:
            await session.rollback()
            doc = await session.get(Document, document_id)
            if doc is not None:
                doc.status = "failed"
                doc.error = (
                    provider_error_message(exc, provider="openai")
                    if is_provider_error(exc)
                    else str(exc)[:2000]
                )
                await session.commit()
            if is_provider_error(exc):
                log_provider_error(logger, f"Ingestion failed for {document_id}", exc)
            else:
                logger.exception("Ingestion failed for %s", document_id)
