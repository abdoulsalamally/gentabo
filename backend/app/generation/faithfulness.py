"""Answer-level faithfulness (grounding) check.

The abstention floor gates RETRIEVAL: if the documents don't hold the answer, no model
runs. This gates GENERATION: once the model has written an answer, we check that every
claim in it is actually supported by the passages it was given -- and flag any that
aren't.

The two together are the honesty story end to end. It is possible, even with relevant
passages retrieved, for a model to add a plausible detail the sources don't contain
(especially without native citations). This catches that, and lets the UI mark an
answer "grounded" or "review" instead of presenting every answer as equally trustworthy.

Most valuable on providers without native citations (OpenAI here). On Anthropic, where
each sentence already carries a verified citation, it is a cheap second belt.

Runs AFTER the answer has fully streamed, so it never delays a single token -- the user
reads the answer immediately, and a grounding verdict follows a moment later.

Best-effort: on any failure it returns None, and the UI simply shows no badge rather
than a false "unverified".
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass

from app.config import settings
from app.ingest.embeddings import client as openai_client
from app.provider_errors import is_provider_error, log_provider_error

logger = logging.getLogger(__name__)

PASSAGE_CHARS = 1200  # per-passage cap for the check prompt

_SYSTEM = (
    "You verify whether an answer is fully supported by source passages. "
    "You are checking grounding, not quality or completeness."
)

_INSTRUCTION = (
    "List any factual claims in the answer that are NOT supported by the passages above "
    "-- things stated in the answer that you cannot find backing for in the sources. "
    "Ignore hedging, generic phrasing, and anything the answer itself says it doesn't "
    'know. Return ONLY JSON: {"unsupported": ["<claim>", ...]}. '
    "If every claim is supported, return {\"unsupported\": []}."
)


@dataclass(slots=True)
class Faithfulness:
    grounded: bool
    unsupported: list[str]


async def check_faithfulness(answer: str, passages: list[str]) -> Faithfulness | None:
    """None means the check didn't run (disabled, nothing to check, or an error)."""
    if not settings.faithfulness_enabled or not answer.strip() or not passages:
        return None

    sources = "\n\n".join(f"[{i + 1}] {p[:PASSAGE_CHARS]}" for i, p in enumerate(passages))
    user = f"Passages:\n\n{sources}\n\n---\n\nAnswer:\n{answer}\n\n{_INSTRUCTION}"

    try:
        response = await openai_client().chat.completions.create(
            model=settings.faithfulness_model,
            messages=[
                {"role": "system", "content": _SYSTEM},
                {"role": "user", "content": user},
            ],
            response_format={"type": "json_object"},
            temperature=0,
        )
        payload = json.loads(response.choices[0].message.content or "{}")
    except Exception as exc:
        if is_provider_error(exc):
            log_provider_error(logger, "Faithfulness check failed", exc)
        else:
            logger.exception("Faithfulness check failed")
        return None

    unsupported = [
        str(c).strip()
        for c in payload.get("unsupported", [])
        if isinstance(c, str) and c.strip()
    ]
    return Faithfulness(grounded=not unsupported, unsupported=unsupported)
