"""Turn a file into ordered blocks of text.

A Block is a semantically coherent region -- a PDF page, a Word section under one
heading, a single slide, one spreadsheet sheet. Chunking happens *within* blocks,
never across them, so a chunk can never straddle two pages and end up citing the
wrong one.

`heading` is the block's own title (slide title, Word heading, sheet name). The
chunker prepends it to every chunk cut from the block. This matters most for slides
and spreadsheets: a bullet reading "Reduce it to 90 days" is useless in isolation and
unfindable by retrieval, but "Retention Policy -- Reduce it to 90 days" is both.
"""

from __future__ import annotations

import csv
import io
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path

import fitz  # PyMuPDF
from docx import Document as DocxDocument
from openpyxl import load_workbook
from pptx import Presentation

TEXT_EXTENSIONS = {".txt", ".md"}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff", ".bmp"}
SUPPORTED_EXTENSIONS = {
    ".pdf",
    ".docx",
    ".pptx",
    ".xlsx",
    ".xlsm",
    ".csv",
    *TEXT_EXTENSIONS,
    *IMAGE_EXTENSIONS,
}

EXTENSION_MIME = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".xlsm": "application/vnd.ms-excel.sheet.macroEnabled.12",
    ".csv": "text/csv",
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".tif": "image/tiff",
    ".tiff": "image/tiff",
    ".bmp": "image/bmp",
}

# Below this, a PDF page is treated as a scan rather than as text. Born-digital pages
# with a stray header would otherwise be sent to OCR for no reason.
MIN_PAGE_CHARS = 40

MAX_SHEET_ROWS = 2000  # a guard against a spreadsheet with 100k empty-ish rows


class UnsupportedFile(Exception):
    pass


@dataclass(slots=True)
class Block:
    text: str
    page_no: int | None = None  # 1-based: PDF page, slide number, sheet number
    heading: str | None = None


@dataclass(slots=True)
class Extraction:
    blocks: list[Block] = field(default_factory=list)
    page_count: int | None = None
    # Pages that carried no extractable text. The pipeline sends these to OCR.
    ocr_pages: list[int] = field(default_factory=list)
    needs_image_ocr: bool = False


def _clean(text: str) -> str:
    # PDFs are full of non-breaking spaces, soft hyphens and ligatures; normalizing
    # keeps them from becoming distinct tokens that quietly hurt retrieval.
    text = unicodedata.normalize("NFKC", text)
    text = text.replace("­", "")
    lines = [line.rstrip() for line in text.splitlines()]
    out: list[str] = []
    blank = 0
    for line in lines:
        if line.strip():
            out.append(line)
            blank = 0
        else:
            blank += 1
            if blank == 1:
                out.append("")
    return "\n".join(out).strip()


def _extract_pdf(path: Path) -> Extraction:
    blocks: list[Block] = []
    ocr_pages: list[int] = []

    with fitz.open(path) as doc:
        page_count = doc.page_count
        for i, page in enumerate(doc, start=1):
            text = _clean(page.get_text("text"))
            # A page that yields nothing is a photograph, not an empty page. Mark it
            # for OCR rather than silently dropping it -- scanned contracts and
            # certificates are exactly what people want to ask about.
            if len(text) < MIN_PAGE_CHARS:
                ocr_pages.append(i)
            if text:
                blocks.append(Block(text=text, page_no=i))

    return Extraction(blocks=blocks, page_count=page_count, ocr_pages=ocr_pages)


def _extract_docx(path: Path) -> Extraction:
    doc = DocxDocument(str(path))
    blocks: list[Block] = []
    heading: str | None = None
    buffer: list[str] = []

    def flush() -> None:
        text = _clean("\n\n".join(buffer))
        if text:
            blocks.append(Block(text=text, heading=heading))
        buffer.clear()

    for para in doc.paragraphs:
        text = para.text.strip()
        if not text:
            continue
        style = (para.style.name or "") if para.style else ""
        if style.startswith("Heading") or style == "Title":
            flush()
            heading = text
        else:
            buffer.append(text)
    flush()

    # Tables carry real content (schedules, rubrics, pricing) and are invisible to
    # doc.paragraphs. Each row becomes a line so the cells stay associated.
    for table in doc.tables:
        rows = [
            " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
            for row in table.rows
        ]
        text = _clean("\n".join(r for r in rows if r))
        if text:
            blocks.append(Block(text=text, heading="Table"))

    return Extraction(blocks=blocks)


def _extract_pptx(path: Path) -> Extraction:
    prs = Presentation(str(path))
    blocks: list[Block] = []

    for i, slide in enumerate(prs.slides, start=1):
        title: str | None = None
        if slide.shapes.title is not None and slide.shapes.title.has_text_frame:
            title = slide.shapes.title.text.strip() or None

        parts: list[str] = []
        for shape in slide.shapes:
            if shape == slide.shapes.title:
                continue
            if shape.has_text_frame:
                text = shape.text_frame.text.strip()
                if text:
                    parts.append(text)
            if shape.has_table:
                for row in shape.table.rows:
                    line = " | ".join(c.text.strip() for c in row.cells if c.text.strip())
                    if line:
                        parts.append(line)

        # Speaker notes are often where the actual explanation lives -- the slide says
        # "3 pillars", the notes say what they are. Dropping them loses the substance.
        if slide.has_notes_slide and slide.notes_slide.notes_text_frame is not None:
            notes = slide.notes_slide.notes_text_frame.text.strip()
            if notes:
                parts.append(f"Speaker notes: {notes}")

        text = _clean("\n\n".join(parts))
        if text or title:
            blocks.append(Block(text=text or (title or ""), page_no=i, heading=title))

    return Extraction(blocks=blocks, page_count=len(prs.slides))


def _rows_to_text(rows: list[list[str]]) -> str:
    """Render rows as pipe-separated lines, carrying the header onto every row.

    A spreadsheet row is meaningless without its header: "Hass | 4kg | 12.50" says
    nothing, while "Variety: Hass | Weight: 4kg | Price: 12.50" is both readable by the
    model and findable by retrieval. Embedding a naked grid of numbers is one of the
    most common reasons RAG fails on spreadsheets.
    """
    if not rows:
        return ""

    header = rows[0]
    header_is_labels = sum(1 for c in header if c and not c.replace(".", "", 1).isdigit()) >= max(
        1, len(header) // 2
    )

    lines: list[str] = []
    if header_is_labels:
        lines.append(" | ".join(header))
        for row in rows[1:]:
            pairs = [
                f"{header[i]}: {value}"
                for i, value in enumerate(row)
                if value and i < len(header) and header[i]
            ]
            if pairs:
                lines.append(" | ".join(pairs))
    else:
        lines.extend(" | ".join(c for c in row if c) for row in rows)

    return _clean("\n".join(line for line in lines if line.strip()))


def _extract_xlsx(path: Path) -> Extraction:
    wb = load_workbook(str(path), data_only=True, read_only=True)
    blocks: list[Block] = []

    for i, sheet in enumerate(wb.worksheets, start=1):
        rows: list[list[str]] = []
        for row in sheet.iter_rows(values_only=True):
            cells = ["" if v is None else str(v).strip() for v in row]
            if any(cells):
                rows.append(cells)
            if len(rows) >= MAX_SHEET_ROWS:
                break

        text = _rows_to_text(rows)
        if text:
            blocks.append(Block(text=text, page_no=i, heading=sheet.title))

    wb.close()
    return Extraction(blocks=blocks, page_count=len(blocks) or None)


def _extract_csv(path: Path) -> Extraction:
    raw = path.read_text(encoding="utf-8", errors="replace")
    # Sniff the delimiter: European exports are frequently semicolon-separated, and
    # parsing those with a comma yields one giant unusable column.
    try:
        dialect = csv.Sniffer().sniff(raw[:4096], delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel  # type: ignore[assignment]

    rows = [
        [c.strip() for c in row]
        for row in csv.reader(io.StringIO(raw), dialect)
        if any(c.strip() for c in row)
    ][:MAX_SHEET_ROWS]

    text = _rows_to_text(rows)
    return Extraction(blocks=[Block(text=text)] if text else [])


def _extract_text(path: Path) -> Extraction:
    text = _clean(path.read_text(encoding="utf-8", errors="replace"))
    return Extraction(blocks=[Block(text=text)] if text else [])


def extract(path: Path, filename: str) -> Extraction:
    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise UnsupportedFile(f"Unsupported file type: {ext or '(none)'}")

    if ext == ".pdf":
        return _extract_pdf(path)
    if ext == ".docx":
        return _extract_docx(path)
    if ext == ".pptx":
        return _extract_pptx(path)
    if ext in (".xlsx", ".xlsm"):
        return _extract_xlsx(path)
    if ext == ".csv":
        return _extract_csv(path)
    if ext in IMAGE_EXTENSIONS:
        # An image is text we cannot read yet; the pipeline sends it to OCR.
        return Extraction(needs_image_ocr=True)
    return _extract_text(path)
