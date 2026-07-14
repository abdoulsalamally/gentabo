"""Token-aware chunking, within block boundaries.

Chunk size is a real tradeoff, not a magic number. Too small and a chunk loses the
context that makes it answerable; too large and the embedding averages several
topics together, so it matches everything weakly and nothing strongly. ~500 tokens
with ~80 tokens of overlap is a sane default for prose; the overlap exists so a
fact that lands on a chunk boundary still appears whole in one of the two chunks.

Phase 3's eval script is what tells us whether these numbers are right for YOUR
corpus. Until then they are defaults, not conclusions.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

import tiktoken

from app.ingest.extract import Block

# Measured on a real 4-page commercial document: at 500 tokens the chunks came out
# 393-444 tokens, each covering several unrelated topics (cold-chain handling AND
# certifications AND packaging). A specific question -- "quelles certifications
# avez-vous ?" -- then scored only 0.306 against a chunk that genuinely contained
# the answer, because the embedding of a 440-token chunk is an average of everything
# in it, and the certifications part is a fraction of that average.
#
# Smaller chunks mean each embedding represents one thing, so a targeted question
# matches it strongly instead of weakly matching a blend. The cost is more chunks and
# slightly more context assembly; both are cheap.
TARGET_TOKENS = 280
OVERLAP_TOKENS = 60

# Deliberately low. An earlier value of 24 silently discarded a Word table --
# "Laptop | 3 years / Monitor | 5 years" -- which is precisely the dense, factual
# content users ask about. Short does not mean worthless. This threshold now only
# catches true scraps (a stray page number, a lone footer), and anything carrying a
# page/slide number is exempt because it is a real, citable location in the file.
MIN_TOKENS = 8

_encoder = tiktoken.get_encoding("cl100k_base")


def count_tokens(text: str) -> int:
    return len(_encoder.encode(text))


@dataclass(slots=True)
class TextChunk:
    content: str
    page_no: int | None
    token_count: int


def _split_paragraphs(text: str) -> list[str]:
    parts = re.split(r"\n\s*\n", text)
    return [p.strip() for p in parts if p.strip()]


def _split_oversized(paragraph: str) -> list[str]:
    """A single paragraph bigger than the target: split on sentences, then hard-split."""
    sentences = re.split(r"(?<=[.!?])\s+", paragraph)
    out: list[str] = []
    current: list[str] = []
    current_tokens = 0

    for sentence in sentences:
        tokens = count_tokens(sentence)

        # One sentence larger than a whole chunk (dense tables, minified text):
        # fall back to slicing the token stream so we never emit an oversized chunk.
        if tokens > TARGET_TOKENS:
            if current:
                out.append(" ".join(current))
                current, current_tokens = [], 0
            ids = _encoder.encode(sentence)
            for i in range(0, len(ids), TARGET_TOKENS):
                out.append(_encoder.decode(ids[i : i + TARGET_TOKENS]))
            continue

        if current_tokens + tokens > TARGET_TOKENS and current:
            out.append(" ".join(current))
            current, current_tokens = [], 0

        current.append(sentence)
        current_tokens += tokens

    if current:
        out.append(" ".join(current))
    return out


def _tail_overlap(text: str) -> str:
    ids = _encoder.encode(text)
    if len(ids) <= OVERLAP_TOKENS:
        return text
    return _encoder.decode(ids[-OVERLAP_TOKENS:])


def chunk_block(block: Block) -> list[TextChunk]:
    pieces: list[str] = []
    for paragraph in _split_paragraphs(block.text):
        if count_tokens(paragraph) > TARGET_TOKENS:
            pieces.extend(_split_oversized(paragraph))
        else:
            pieces.append(paragraph)

    chunks: list[TextChunk] = []
    current: list[str] = []
    current_tokens = 0
    carry = ""  # overlap text from the previous chunk in this block

    def flush() -> None:
        nonlocal current, current_tokens, carry
        if not current:
            return
        body = "\n\n".join(current)
        text = f"{carry}\n\n{body}" if carry else body

        # The heading is part of the chunk's text, not metadata, because it has to
        # be visible to BOTH the embedding and the full-text index -- and to Claude
        # when it reads the chunk as a source.
        if block.heading and not text.lstrip().startswith(block.heading):
            text = f"{block.heading}\n\n{text}"

        chunks.append(
            TextChunk(content=text.strip(), page_no=block.page_no, token_count=count_tokens(text))
        )
        carry = _tail_overlap(body)
        current, current_tokens = [], 0

    for piece in pieces:
        tokens = count_tokens(piece)
        if current_tokens + tokens > TARGET_TOKENS and current:
            flush()
        current.append(piece)
        current_tokens += tokens
    flush()

    return chunks


def chunk_blocks(blocks: list[Block]) -> list[TextChunk]:
    chunks: list[TextChunk] = []
    for block in blocks:
        for chunk in chunk_block(block):
            # Drop scraps, but never drop a slide: a sparse slide ("Q&A", a chart
            # title) is still a real, citable location in the deck.
            if chunk.token_count >= MIN_TOKENS or chunk.page_no is not None:
                chunks.append(chunk)
    return chunks
