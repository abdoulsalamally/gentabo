"""Provider-agnostic generation interface.

The one thing that genuinely differs between providers is CITATION FIDELITY.

  Anthropic  -- native citations. Each chunk is passed as a document block with
                citations enabled, and the API returns structured citation objects
                carrying the exact cited_text and its character offsets in the
                source. The API produces them from the source text, so a citation
                cannot point at text that isn't there. verified=True.

  OpenAI     -- no citation mechanism for context you retrieved yourself (their
                annotations only come from their own hosted vector store). The model
                writes [1]/[2] markers and we parse them. We can check the marker
                refers to a real chunk; we CANNOT check the chunk supports the
                claim. verified=False.

Everything else -- abstention, retrieval, tenancy -- is provider-independent. The
abstention gate runs before any model is called, so switching providers cannot
weaken the "I don't have that in my knowledge base" guarantee.

`verified` is surfaced to the UI so it can be honest about which kind of citation
the user is looking at, rather than quietly presenting a model's claim as a fact.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Literal, Protocol

from app.retrieval.search import RetrievedChunk


@dataclass(slots=True)
class Citation:
    chunk_index: int  # index into the chunks handed to the generator
    cited_text: str
    start_char: int | None
    end_char: int | None
    verified: bool


@dataclass(slots=True)
class TextDelta:
    text: str


@dataclass(slots=True)
class CitationEvent:
    citation: Citation


@dataclass(slots=True)
class Usage:
    input_tokens: int | None = None
    output_tokens: int | None = None


Event = TextDelta | CitationEvent | Usage


@dataclass(slots=True)
class Turn:
    role: Literal["user", "assistant"]
    content: str


class Generator(Protocol):
    name: str
    model: str
    supports_verified_citations: bool

    def stream(
        self,
        *,
        system: str,
        history: list[Turn],
        question: str,
        chunks: list[RetrievedChunk],
    ) -> AsyncIterator[Event]: ...
