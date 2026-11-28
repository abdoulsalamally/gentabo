"""Anthropic generation with native API citations.

Each retrieved chunk is passed as a `document` content block with citations enabled.
The API then returns structured citation objects -- the exact `cited_text` and its
character offsets within the source document -- attached to the sentences they
support. The citations are produced by the API from the source text, so a citation
cannot point at text that is not in the chunk. verified=True.

No [1]/[2] markers to prompt for, and nothing to regex out of the prose.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from functools import lru_cache
from typing import Any

from anthropic import AsyncAnthropic

from app.config import settings
from app.generation.base import Citation, CitationEvent, Event, TextDelta, Turn, Usage
from app.provider_credentials import anthropic_api_key
from app.retrieval.search import RetrievedChunk

# Deliberately empty: citation mechanics are handled by the API, not by asking the
# model to write markers. Telling it to also emit "[1]" would produce duplicate,
# unverified citations alongside the real ones.
CITATION_INSTRUCTIONS = ""

@lru_cache(maxsize=32)
def _client_for_key(api_key: str) -> AsyncAnthropic:
    return AsyncAnthropic(api_key=api_key)


def _get_client() -> AsyncAnthropic:
    api_key = anthropic_api_key()
    if not api_key:
        raise RuntimeError("No Anthropic API key is configured for this tenant.")
    return _client_for_key(api_key)


class AnthropicGenerator:
    name = "anthropic"
    supports_verified_citations = True

    def __init__(self, model: str | None = None) -> None:
        self.model = model or settings.anthropic_generation_model

    async def stream(
        self,
        *,
        system: str,
        history: list[Turn],
        question: str,
        chunks: list[RetrievedChunk],
    ) -> AsyncIterator[Event]:
        # document_index in the returned citations is the position of the document
        # block within this list, which is how we map a citation back to its chunk.
        content: list[dict[str, Any]] = [
            {
                "type": "document",
                "source": {
                    "type": "text",
                    "media_type": "text/plain",
                    "data": chunk.content,
                },
                "title": chunk.filename,
                "context": f"Page {chunk.page_no}" if chunk.page_no else None,
                "citations": {"enabled": True},
            }
            for chunk in chunks
        ]
        content.append({"type": "text", "text": question})

        messages: list[dict[str, Any]] = [
            {"role": t.role, "content": t.content} for t in history
        ]
        messages.append({"role": "user", "content": content})

        async with _get_client().messages.stream(
            model=self.model,
            max_tokens=4096,
            system=system,
            messages=messages,  # type: ignore[arg-type]
            thinking={"type": "adaptive"},
            output_config={"effort": "medium"},
        ) as stream:
            async for event in stream:
                if event.type != "content_block_delta":
                    continue

                delta = event.delta
                if delta.type == "text_delta":
                    yield TextDelta(delta.text)

                elif delta.type == "citations_delta":
                    citation = delta.citation
                    index = getattr(citation, "document_index", None)
                    if index is None or not 0 <= index < len(chunks):
                        continue
                    yield CitationEvent(
                        Citation(
                            chunk_index=index,
                            cited_text=getattr(citation, "cited_text", "") or "",
                            start_char=getattr(citation, "start_char_index", None),
                            end_char=getattr(citation, "end_char_index", None),
                            verified=True,
                        )
                    )

            final = await stream.get_final_message()
            yield Usage(
                input_tokens=final.usage.input_tokens,
                output_tokens=final.usage.output_tokens,
            )
