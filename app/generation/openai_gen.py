"""OpenAI generation with parsed citation markers.

Citations here are ASSERTED BY THE MODEL, not produced by the API from the source
text. We parse [1]/[2] markers out of the stream and map them back to chunks. We can
verify a marker points at a real chunk we actually supplied; we cannot verify the
chunk supports the sentence. Hence verified=False on every citation from this
provider -- the UI says so rather than passing a claim off as a fact.
"""

from __future__ import annotations

import re
from collections.abc import AsyncIterator
from functools import lru_cache

from openai import AsyncOpenAI

from app.config import settings
from app.generation.base import Citation, CitationEvent, Event, TextDelta, Turn, Usage
from app.generation.prompting import render_sources_block
from app.provider_credentials import openai_api_key
from app.retrieval.search import RetrievedChunk

CITATION_INSTRUCTIONS = """\
Citing your sources.

The sources are numbered. After any sentence that draws on a source, cite it inline \
with its number in square brackets, like [1], or [2][3] where several apply. Cite the \
source that actually supports the sentence -- do not cite a source you did not use, \
and do not attach a number to a sentence it does not support. Every factual claim you \
make should carry a citation.\
"""

_MARKER = re.compile(r"\[(\d{1,2})\]")

@lru_cache(maxsize=32)
def _client_for_key(api_key: str) -> AsyncOpenAI:
    return AsyncOpenAI(api_key=api_key)


def _get_client() -> AsyncOpenAI:
    api_key = openai_api_key()
    if not api_key:
        raise RuntimeError("No OpenAI API key is configured for this tenant.")
    return _client_for_key(api_key)


class OpenAIGenerator:
    name = "openai"
    supports_verified_citations = False

    def __init__(self, model: str | None = None) -> None:
        self.model = model or settings.openai_generation_model

    async def stream(
        self,
        *,
        system: str,
        history: list[Turn],
        question: str,
        chunks: list[RetrievedChunk],
    ) -> AsyncIterator[Event]:
        sources = render_sources_block(chunks)
        user_content = (
            f"Sources:\n\n{sources}\n\n"
            f"---\n\n"
            f"Question: {question}"
        )

        messages: list[dict[str, str]] = [{"role": "system", "content": system}]
        messages += [{"role": t.role, "content": t.content} for t in history]
        messages.append({"role": "user", "content": user_content})

        stream = await _get_client().chat.completions.create(
            model=self.model,
            messages=messages,  # type: ignore[arg-type]
            stream=True,
            stream_options={"include_usage": True},
        )

        buffer: list[str] = []
        seen: set[int] = set()

        async for event in stream:
            if event.usage is not None:
                yield Usage(
                    input_tokens=event.usage.prompt_tokens,
                    output_tokens=event.usage.completion_tokens,
                )

            if not event.choices:
                continue
            delta = event.choices[0].delta
            if not delta or not delta.content:
                continue

            text = delta.content
            buffer.append(text)
            yield TextDelta(text)

            # Markers can be split across deltas ("[" then "1]"), so scan the
            # accumulated text rather than the fragment, and dedupe.
            for match in _MARKER.finditer("".join(buffer)):
                index = int(match.group(1)) - 1
                if index in seen:
                    continue
                # A model can cite [9] when we gave it 4 sources. Drop it rather
                # than surface a citation that points nowhere.
                if not 0 <= index < len(chunks):
                    continue
                seen.add(index)
                yield CitationEvent(
                    Citation(
                        chunk_index=index,
                        # The whole chunk is the evidence -- the model told us which
                        # source it used, not which span within it.
                        cited_text=chunks[index].content,
                        start_char=None,
                        end_char=None,
                        verified=False,
                    )
                )
