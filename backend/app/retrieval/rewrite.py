"""Conversational query rewriting.

Each question is retrieved in isolation. That is correct for a first question and
wrong for a follow-up: "what about calibre 18?" or "and the price?" carry no subject,
so vector and keyword search have almost nothing to match on, and the assistant either
retrieves the wrong thing or wrongly refuses.

Before searching, we rewrite the follow-up into a standalone query using the recent
turns -- "what about calibre 18?" becomes "price per carton for calibre 18 avocados".

Two design decisions that matter:

  - Only the SEARCH sees the rewrite. Generation still receives the user's original
    words and the real history, so the model answers the actual question in the user's
    phrasing -- the rewrite is a retrieval aid, not a rephrasing of the conversation.
  - It is skipped entirely on the first message (no history = nothing to resolve), so
    the common case pays no extra latency.

Best-effort: any failure, or an empty/oversized result, falls back to the original
question. A rewriter outage degrades follow-up retrieval; it never breaks a turn.
"""

from __future__ import annotations

import logging

from app.config import settings
from app.generation.base import Turn
from app.ingest.embeddings import client as openai_client
from app.provider_errors import is_provider_error, log_provider_error

logger = logging.getLogger(__name__)

HISTORY_TURNS = 6  # recent turns given to the rewriter
MAX_QUERY_CHARS = 400

_SYSTEM = (
    "You rewrite a user's latest message into a standalone search query for a document "
    "search engine, using the conversation for context. Resolve pronouns and implicit "
    "references (it, that, the previous one) into explicit terms. Do NOT answer the "
    "question. If the message is already self-contained, return it unchanged. Reply with "
    "ONLY the query text, no quotes, no preamble."
)


async def rewrite_query(question: str, history: list[Turn]) -> str:
    """Return a standalone search query. Falls back to `question` on any problem."""
    if not settings.query_rewrite_enabled or not history:
        return question

    recent = history[-HISTORY_TURNS:]
    transcript = "\n".join(f"{t.role.capitalize()}: {t.content}" for t in recent)
    user = f"Conversation so far:\n{transcript}\n\nLatest message: {question}\n\nStandalone query:"

    try:
        response = await openai_client().chat.completions.create(
            model=settings.query_rewrite_model,
            messages=[
                {"role": "system", "content": _SYSTEM},
                {"role": "user", "content": user},
            ],
            temperature=0,
            max_tokens=120,
        )
        rewritten = (response.choices[0].message.content or "").strip().strip('"').strip()
    except Exception as exc:
        if is_provider_error(exc):
            log_provider_error(logger, "Query rewrite failed; using the original question", exc)
        else:
            logger.exception("Query rewrite failed; using the original question")
        return question

    # Guard against a model that ignored instructions and answered, or returned nothing.
    if not rewritten or len(rewritten) > MAX_QUERY_CHARS:
        return question
    return rewritten
