import logging
import uuid
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import func, select

from app.config import settings
from app.deps import AdminUser, CurrentUser, Repo
from app.ingest.extract import EXTENSION_MIME, SUPPORTED_EXTENSIONS  # noqa: F401
from app.ingest.pipeline import ingest_document
from app.models import Category, Chunk, Document, Tenant
from app.provider_credentials import credentials_for_tenant, missing_api_keys
from app.schemas import DocumentOut, DocumentUpdate, PassageOut

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/documents", tags=["documents"])

# Scans are heavy: a 40-page 200-DPI PDF can run to tens of megabytes.
MAX_UPLOAD_BYTES = 50 * 1024 * 1024


async def _require_embedding_key(repo: Repo) -> None:
    tenant = await repo.session.get(Tenant, repo.tenant_id)
    assert tenant is not None
    missing = missing_api_keys(
        credentials_for_tenant(tenant), require_answer_provider=False
    )
    if missing:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "Configure an OpenAI API key in Settings before uploading or reprocessing documents.",
        )


def _to_out(doc: Document, category_name: str | None) -> DocumentOut:
    return DocumentOut(
        id=doc.id,
        filename=doc.filename,
        mime=doc.mime,
        size_bytes=doc.size_bytes,
        page_count=doc.page_count,
        chunk_count=doc.chunk_count,
        status=doc.status,  # type: ignore[arg-type]
        error=doc.error,
        category_id=doc.category_id,
        category_name=category_name,
        created_at=doc.created_at,
    )


@router.get("", response_model=list[DocumentOut])
async def list_documents(user: CurrentUser, repo: Repo) -> list[DocumentOut]:
    """Readable by any member -- they need to see what the assistant can draw on."""
    stmt = (
        repo.select(Document)
        .add_columns(Category.name)
        .outerjoin(Category, Document.category_id == Category.id)
        .order_by(Document.created_at.desc())
    )
    rows = await repo.session.execute(stmt)
    return [_to_out(doc, name) for doc, name in rows.all()]


@router.post("", response_model=DocumentOut, status_code=status.HTTP_202_ACCEPTED)
async def upload_document(
    admin: AdminUser,
    repo: Repo,
    background: BackgroundTasks,
    file: UploadFile = File(...),
    category_id: uuid.UUID | None = Form(default=None),
) -> DocumentOut:
    await _require_embedding_key(repo)
    filename = Path(file.filename or "").name  # strip any path components
    if not filename:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Missing filename.")

    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        supported = ", ".join(sorted(SUPPORTED_EXTENSIONS))
        raise HTTPException(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            f"Unsupported file type '{ext or '(none)'}'. Supported: {supported}",
        )

    category_name: str | None = None
    if category_id is not None:
        category = await repo.get(Category, category_id)
        if category is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Category not found.")
        category_name = category.name

    payload = await file.read()
    if not payload:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "File is empty.")
    if len(payload) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            f"File exceeds the {MAX_UPLOAD_BYTES // (1024 * 1024)}MB limit.",
        )

    doc_id = uuid.uuid4()
    # Files are stored under a tenant directory, named by document id rather than by
    # the uploaded filename: two tenants uploading "handbook.pdf" must not collide,
    # and a hostile filename must not escape the storage root.
    tenant_dir = Path(settings.storage_dir) / str(repo.tenant_id)
    tenant_dir.mkdir(parents=True, exist_ok=True)
    storage_path = tenant_dir / f"{doc_id}{ext}"
    storage_path.write_bytes(payload)

    doc = Document(
        id=doc_id,
        tenant_id=repo.tenant_id,
        category_id=category_id,
        uploaded_by=admin.id,
        filename=filename,
        mime=EXTENSION_MIME.get(ext, file.content_type or "application/octet-stream"),
        size_bytes=len(payload),
        storage_path=str(storage_path),
        status="pending",
    )
    repo.session.add(doc)
    await repo.session.commit()
    await repo.session.refresh(doc)

    # Parsing and embedding take seconds to minutes; the client polls `status`.
    background.add_task(ingest_document, doc.id)

    return _to_out(doc, category_name)


@router.patch("/{document_id}", response_model=DocumentOut)
async def update_document(
    document_id: uuid.UUID, body: DocumentUpdate, admin: AdminUser, repo: Repo
) -> DocumentOut:
    """Move a document between categories after upload.

    Without this, a document uploaded before its category existed is stranded as
    uncategorized forever, and scoping a conversation to that category finds nothing.
    """
    doc = await repo.get(Document, document_id)
    if doc is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found.")

    category_name: str | None = None
    if body.category_id is not None:
        category = await repo.get(Category, body.category_id)
        if category is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Category not found.")
        category_name = category.name

    # Category only affects retrieval filtering, not the chunks, so no re-ingest.
    doc.category_id = body.category_id
    await repo.session.commit()
    await repo.session.refresh(doc)
    return _to_out(doc, category_name)


@router.post("/{document_id}/reingest", response_model=DocumentOut)
async def reingest_document(
    document_id: uuid.UUID, admin: AdminUser, repo: Repo, background: BackgroundTasks
) -> DocumentOut:
    """Re-run the pipeline -- for a failed upload, or after chunking is retuned."""
    await _require_embedding_key(repo)
    doc = await repo.get(Document, document_id)
    if doc is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found.")
    if not Path(doc.storage_path).exists():
        raise HTTPException(status.HTTP_409_CONFLICT, "The stored file is missing; re-upload it.")

    doc.status = "pending"
    doc.error = None
    await repo.session.commit()
    background.add_task(ingest_document, doc.id)
    return _to_out(doc, None)


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(document_id: uuid.UUID, admin: AdminUser, repo: Repo) -> None:
    doc = await repo.get(Document, document_id)
    if doc is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found.")

    path = Path(doc.storage_path)
    await repo.session.delete(doc)  # chunks cascade; citations are SET NULL
    await repo.session.commit()

    # The row is the source of truth. If the file is already gone, that's fine --
    # but a failure to unlink must not roll back a delete the admin has been told
    # succeeded, so it's logged rather than raised.
    try:
        path.unlink(missing_ok=True)
    except OSError:
        logger.warning("Could not remove file for document %s at %s", document_id, path)


@router.get("/{document_id}/file")
async def document_file(
    document_id: uuid.UUID, user: CurrentUser, repo: Repo
) -> FileResponse:
    """Stream the original file back.

    Readable by any member -- they can already see the document list and its citations,
    so withholding the source they are being asked to trust would be perverse.

    `inline` so the browser renders a PDF or image in place rather than downloading it.
    repo.get() is tenant-scoped, so one tenant cannot read another's file by guessing an
    id -- the same guard as everywhere else.
    """
    doc = await repo.get(Document, document_id)
    if doc is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found.")

    path = Path(doc.storage_path)
    if not path.is_file():
        raise HTTPException(
            status.HTTP_410_GONE,
            "The original file is no longer on disk. Re-upload it to restore the preview.",
        )

    return FileResponse(
        path,
        media_type=doc.mime,
        filename=doc.filename,
        content_disposition_type="inline",
    )


@router.get("/{document_id}/passages", response_model=list[PassageOut])
async def document_passages(
    document_id: uuid.UUID, user: CurrentUser, repo: Repo
) -> list[Chunk]:
    """The text the assistant actually reads.

    This is the preview for formats a browser cannot render (Word, Excel, PowerPoint),
    and it is more useful than a rendering would be: it shows exactly what was extracted
    -- including OCR output and the speaker notes pulled out of a deck -- so an admin can
    see why an answer did or didn't come out of a file.
    """
    doc = await repo.get(Document, document_id)
    if doc is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found.")

    result = await repo.session.execute(
        select(Chunk).where(Chunk.document_id == doc.id).order_by(Chunk.ordinal)
    )
    return list(result.scalars())


@router.get("/stats")
async def document_stats(user: CurrentUser, repo: Repo) -> dict[str, int]:
    """What the assistant currently knows. Drives the admin dashboard."""
    docs = await repo.session.execute(
        select(Document.status, func.count()).where(
            Document.tenant_id == repo.tenant_id
        ).group_by(Document.status)
    )
    by_status = {status_: count for status_, count in docs.all()}
    chunks = await repo.session.execute(
        select(func.count()).select_from(Chunk).where(Chunk.tenant_id == repo.tenant_id)
    )
    return {
        "documents_total": sum(by_status.values()),
        "documents_ready": by_status.get("ready", 0),
        "documents_failed": by_status.get("failed", 0),
        "documents_processing": by_status.get("processing", 0) + by_status.get("pending", 0),
        "chunks": chunks.scalar_one(),
    }
