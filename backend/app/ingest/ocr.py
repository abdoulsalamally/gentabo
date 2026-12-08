"""OCR for scanned documents and images.

A scanned PDF is a stack of photographs. PyMuPDF extracts nothing from it, and until
now that was simply a dead end -- the upload failed with "needs OCR" and the admin was
left to solve it themselves. Since scanned contracts, certificates and signed forms are
exactly the documents people most want to ask questions about, that was a real hole.

We use the vision model rather than a local Tesseract install. It needs no system
binary (a hard requirement on Windows, where Tesseract is a manual install), it handles
rotated and photographed pages far better, and it preserves table structure -- which
matters enormously here, because a scanned price list is a table and a garbled one is
worse than nothing.

Cost is real, so OCR is a FALLBACK, never the default path: it runs only when a page
yields no extractable text. A born-digital PDF never touches it.
"""

from __future__ import annotations

import asyncio
import base64
import logging
from pathlib import Path

import fitz  # PyMuPDF

from app.config import settings
from app.ingest.embeddings import client as openai_client
from app.provider_errors import is_provider_error, log_provider_error

logger = logging.getLogger(__name__)

# 200 DPI is the sweet spot: enough for small print, without producing images so
# large that the token cost and latency balloon.
RENDER_DPI = 200

PROMPT = (
    "Transcribe every piece of text in this page image, exactly as written. "
    "Preserve the reading order, headings, and line breaks. "
    "Render tables as rows with cells separated by | . "
    "Do not translate, summarise, correct, or comment. "
    "If the page contains no text at all, reply with exactly: [NO TEXT]"
)

NO_TEXT = "[NO TEXT]"


async def _transcribe(png: bytes) -> str:
    data_url = f"data:image/png;base64,{base64.b64encode(png).decode()}"
    response = await openai_client().chat.completions.create(
        model=settings.ocr_model,
        messages=[
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": PROMPT},
                    {"type": "image_url", "image_url": {"url": data_url, "detail": "high"}},
                ],
            }
        ],
    )
    text = (response.choices[0].message.content or "").strip()
    return "" if text == NO_TEXT else text


def _render(page: fitz.Page) -> bytes:
    return page.get_pixmap(dpi=RENDER_DPI).tobytes("png")


def _render_pdf_page(path: Path, page_no: int) -> bytes:
    with fitz.open(path) as doc:
        return _render(doc[page_no - 1])


async def ocr_pdf_pages(path: Path, page_numbers: list[int]) -> dict[int, str]:
    """OCR the given 1-based pages. Returns {page_no: text} for pages that had text."""
    if not page_numbers:
        return {}

    if len(page_numbers) > settings.ocr_max_pages:
        logger.warning(
            "OCR capped at %d pages (document needs %d)",
            settings.ocr_max_pages,
            len(page_numbers),
        )
        page_numbers = page_numbers[: settings.ocr_max_pages]

    # Render only after acquiring the semaphore. Holding every page image at once can
    # use hundreds of MB for a large scan, before any OCR request has even started.
    semaphore = asyncio.Semaphore(settings.ocr_concurrency)

    async def one(page_no: int) -> tuple[int, str]:
        async with semaphore:
            try:
                png = await asyncio.to_thread(_render_pdf_page, path, page_no)
                return page_no, await _transcribe(png)
            except Exception as exc:
                if is_provider_error(exc):
                    log_provider_error(logger, f"OCR failed on page {page_no}", exc)
                else:
                    logger.exception("OCR failed on page %d", page_no)
                return page_no, ""

    results = await asyncio.gather(*(one(n) for n in page_numbers))
    return {n: text for n, text in results if text}


async def ocr_image(path) -> str:
    with open(path, "rb") as fh:
        raw = fh.read()

    # Normalise through PyMuPDF so any supported image format arrives as PNG.
    with fitz.open(stream=raw, filetype="image") as doc:
        png = doc[0].get_pixmap(dpi=RENDER_DPI).tobytes("png")

    try:
        return await _transcribe(png)
    except Exception as exc:
        if is_provider_error(exc):
            log_provider_error(logger, f"OCR failed for image {path}", exc)
        else:
            logger.exception("OCR failed for image %s", path)
        return ""
