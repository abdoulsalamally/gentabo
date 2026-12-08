"""LLM cross-encoder reranking.

Hybrid retrieval + RRF is tuned for RECALL: get the right passage somewhere into the
top ~15. It is deliberately blunt about PRECISION -- RRF scores a passage by its rank
in each list, never by how well it answers *this specific question*. So the passage
that actually contains the answer often sits at position 4, not position 1, and a
generation model handed eight passages in a mediocre order writes a mediocre answer.

A reranker fixes the ordering. It reads the query and each candidate passage together
and scores their real relevance, so the passage that answers the question rises to the
top and the near-misses fall away. We then keep only the best few, which also means the
generation prompt is shorter and cheaper.

Why an LLM reranker rather than a cross-encoder model (BGE, Cohere, Voyage):

  - No new heavyweight dependency. A local cross-encoder means torch, which has no
    Python 3.14 wheels today and would be a slow CPU dependency on a small VPS.
  - No new vendor / API key. It reuses the OpenAI client already configured.
  - A cheap, fast model (gpt-4o-mini) is more than good enough at "is this passage
    relevant to this question", which is a far easier task than generation.

It is best-effort by design: any failure returns the passages in their original order,
so a reranker outage degrades quality but never breaks retrieval.
"""

from __future__ import annotations

import json
import logging

from app.config import settings
from app.ingest.embeddings import client as openai_client
from app.provider_errors import is_provider_error, log_provider_error

logger = logging.getLogger(__name__)

_SYSTEM = (
    "You rate how well each passage answers a user's question. "
    "You are not answering the question -- only judging relevance."
)

_INSTRUCTION = (
    "Score each passage from 0 to 10 for how directly it helps answer the question:\n"
    "  10 = contains the answer outright\n"
    "  5  = related and useful context, but not the answer\n"
    "  0  = unrelated\n"
    'Return ONLY JSON: {"scores": [{"i": <passage number>, "s": <0-10>}, ...]}. '
    "Include every passage exactly once."
)


async def rerank_scores(query: str, passages: list[str]) -> list[float] | None:
    """Return a 0..1 relevance score per passage, aligned to the input order.

    None means "reranking did not run" (disabled, empty input, or an error) -- the
    caller must treat that as 'keep the existing order', never as a failure.
    """
    if not settings.rerank_enabled or not passages:
        return None

    numbered = "\n\n".join(
        f"[{i}] {p[: settings.rerank_passage_chars]}" for i, p in enumerate(passages)
    )
    user = f"Question: {query}\n\nPassages:\n\n{numbered}\n\n{_INSTRUCTION}"

    try:
        response = await openai_client().chat.completions.create(
            model=settings.rerank_model,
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
            log_provider_error(logger, "Rerank failed; falling back to fused order", exc)
        else:
            logger.exception("Rerank failed; falling back to fused order")
        return None

    # Default to a neutral 0.5 so a passage the model forgot to score is neither
    # promoted nor dropped, rather than silently sent to the bottom.
    scores = [0.5] * len(passages)
    for item in payload.get("scores", []):
        try:
            i = int(item["i"])
            s = float(item["s"])
        except (KeyError, TypeError, ValueError):
            continue
        if 0 <= i < len(passages):
            scores[i] = max(0.0, min(1.0, s / 10.0))

    return scores
