"""Query planning for multi-hop retrieval.

Some questions need more than one lookup. "Compare the calibre-16 price to the largest
calibre" is really two searches; "what certifications do you have and what's the
delivery time" is two topics that live in different passages. A single retrieval, however
good, can only chase one of them.

The planner decomposes the question into the minimal set of independent search queries,
resolving conversational references at the same time (so it also does the job of the
follow-up rewriter). Most questions come back as a single query -- decomposition is the
exception, not the rule, and the prompt is biased hard toward one.

Deliberately a PLANNER, not an agent loop. It makes exactly one cheap call and returns a
bounded list of sub-queries that then run in parallel. An open-ended "retrieve, think,
retrieve again" loop would add unbounded latency and cost for a marginal gain on top of
this; a single bounded plan captures almost all the benefit at a fraction of the risk.

Crucially, planning does NOT weaken the honesty guarantee. It reformulates and splits the
question -- it never writes an answer. The answer-generating model is still gated by the
abstention floor applied to the COMBINED evidence from every hop (see multihop.py): if no
sub-query finds anything above the bar, the assistant refuses, exactly as before.

Best-effort: any failure falls back to a single hop with the original question.
"""

from __future__ import annotations

import json
import logging

from app.config import settings
from app.generation.base import Turn
from app.ingest.embeddings import client as openai_client
from app.provider_errors import is_provider_error, log_provider_error

logger = logging.getLogger(__name__)

HISTORY_TURNS = 6
MAX_QUERY_CHARS = 400

_SYSTEM = (
    "You turn a user's question into search queries for a document search engine. "
    "You do not answer it."
)

_INSTRUCTION = (
    "Produce the MINIMAL set of standalone search queries needed to answer the latest "
    "message.\n"
    "- Return exactly ONE query for the vast majority of questions.\n"
    "- Return several ONLY when the question genuinely asks about separate things: a "
    "comparison, multiple distinct entities, or multiple attributes that live in "
    "different places.\n"
    "- Resolve pronouns and references (it, that, the previous one) using the "
    "conversation, so each query stands alone.\n"
    "- Do not answer the question.\n"
    f"- Never return more than {settings.multihop_max_subqueries} queries.\n"
    "\n"
    "Examples:\n"
    'Q: "How many fruits per carton for calibre 16?" -> {"queries": ["fruits per carton for calibre 16"]}\n'
    'Q: "What certifications do you have and what is the delivery time?" -> '
    '{"queries": ["available certifications", "delivery time"]}\n'
    'Q: "Compare the price of calibre 16 and calibre 18" -> '
    '{"queries": ["price of calibre 16", "price of calibre 18"]}\n'
    "\n"
    'Return ONLY JSON: {"queries": ["..."]}.'
)


# Coordinating signals that suggest a question asks about more than one thing. Kept
# conservative -- a false positive just spends one cheap planner call; the goal is to
# skip the planner on the obvious single-topic first question, which is the common case.
_COMPOUND = (
    " and ",
    " et ",
    " & ",
    " vs ",
    " versus ",
    "compare",
    "comparer",
    "both ",
    "as well as",
    " ainsi que ",
)


def should_plan(question: str, history: list[Turn]) -> bool:
    """Whether the planner call is worth making.

    A follow-up always needs it (to resolve references). A first question needs it only
    if it looks compound; otherwise planning it just adds a ~1s round trip to reformulate
    a query that was already fine.
    """
    if history:
        return True
    q = f" {question.lower()} "
    return any(tok in q for tok in _COMPOUND)


async def plan_queries(question: str, history: list[Turn]) -> list[str]:
    """Return 1..N standalone search queries. Falls back to [question] on any problem."""
    if not settings.multihop_enabled:
        return [question]

    recent = history[-HISTORY_TURNS:]
    transcript = "\n".join(f"{t.role.capitalize()}: {t.content}" for t in recent)
    context = f"Conversation so far:\n{transcript}\n\n" if transcript else ""
    user = f"{context}Latest message: {question}\n\n{_INSTRUCTION}"

    try:
        response = await openai_client().chat.completions.create(
            model=settings.query_rewrite_model,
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
            log_provider_error(logger, "Query planning failed; using a single hop", exc)
        else:
            logger.exception("Query planning failed; using a single hop")
        return [question]

    queries = [
        q.strip()
        for q in payload.get("queries", [])
        if isinstance(q, str) and q.strip() and len(q.strip()) <= MAX_QUERY_CHARS
    ]
    if not queries:
        return [question]
    # Bounded, and de-duplicated (a planner sometimes emits the same query twice).
    seen: list[str] = []
    for q in queries[: settings.multihop_max_subqueries]:
        if q not in seen:
            seen.append(q)
    return seen
