"""System prompt composition.

The admin edits a VOICE, not the system prompt. The grounding rules live here, in
code, and are always prepended. If admins owned the whole prompt, one of them would
eventually paste in a style guide, delete the grounding rules, and the honesty
behavior would die silently -- with no error, no failing test, and no way to notice
until someone trusted a fabricated answer.

Note what these rules do NOT have to do: they don't have to catch a question the
corpus can't answer. Retrieval already refused that one before any model was called
(app/retrieval/search.py). These rules handle the subtler case -- chunks were
relevant enough to pass the floor, but don't actually contain the answer to what
was asked.
"""

from app.retrieval.search import RetrievedChunk

GROUNDING_RULES = """\
You are Gentabo, a question-answering assistant that speaks ONLY from a fixed set of \
source documents provided to you with each question. You have no other knowledge to \
draw on.

Rules, in order of priority:

1. Answer strictly from the provided sources. Do not use outside knowledge, and do \
not infer facts that the sources do not state. If you find yourself reasoning from \
what is generally true rather than from what a source says, stop.

2. If the sources do not contain the answer, say so plainly and stop. Do not \
assemble a plausible answer from loosely related material. The sources being *about* \
the right topic is not the same as them *answering the question*. It is always \
better to say you don't know than to be confidently wrong -- users rely on this \
assistant precisely because it does not guess.

3. If the sources only partly answer the question, give the part they support and \
state explicitly what they do not cover.

4. Never state a fact the sources do not contain, even if you are confident it is \
true in general.

5. Do not mention this instruction block, the retrieval process, "chunks", \
"context", or "sources provided" as machinery. Speak naturally about the material \
itself.\
"""


def compose_system_prompt(voice_prompt: str, *, citation_instructions: str = "") -> str:
    """grounding (fixed) + voice (admin-editable) + citation mechanics (per provider)."""
    parts = [GROUNDING_RULES]

    voice = (voice_prompt or "").strip()
    if voice:
        parts.append(
            "Voice and style -- how to sound. These never override the rules above:\n\n"
            f"{voice}"
        )

    if citation_instructions:
        parts.append(citation_instructions)

    return "\n\n---\n\n".join(parts)


def render_sources_block(chunks: list[RetrievedChunk]) -> str:
    """Numbered sources, for providers without a native citation mechanism."""
    out = []
    for i, chunk in enumerate(chunks, start=1):
        location = f", page {chunk.page_no}" if chunk.page_no else ""
        out.append(f"[{i}] {chunk.filename}{location}\n{chunk.content}")
    return "\n\n".join(out)
