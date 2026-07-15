"""Multi-hop retrieval: run several sub-queries and merge their evidence.

Given the sub-queries from the planner, this runs a full hybrid search (dense + lexical
+ rerank) for each, in parallel, then merges the results into one evidence set the
generation model answers from.

Two properties are load-bearing:

  Coverage. For "compare X and Y", a naive union sorted by score can let the stronger
  topic crowd the other out of the context entirely. So each hop contributes its own top
  passages before merging -- both halves of a comparison are represented.

  Honesty, unchanged. The abstention decision is applied to the COMBINED evidence: we
  answer if ANY sub-query cleared the floor, and refuse only if every one came up empty.
  No sub-query finding anything means no answer is generated -- the same guarantee as
  single-hop retrieval, just measured across all hops.

Each hop takes its own database session, because they run concurrently and an
AsyncSession is not safe for concurrent use.
"""

from __future__ import annotations

import asyncio
import uuid

from app.config import settings
from app.db import SessionLocal
from app.retrieval.search import RetrievedChunk, SearchResult, StatusHook, hybrid_search


async def _one_hop(
    tenant_id: uuid.UUID,
    query: str,
    category_id: uuid.UUID | None,
    top_k: int,
    on_status: StatusHook | None = None,
) -> tuple[str, SearchResult]:
    async with SessionLocal() as session:
        result = await hybrid_search(
            session,
            tenant_id=tenant_id,
            query=query,
            category_id=category_id,
            top_k=top_k,
            on_status=on_status,
        )
    return query, result


async def multi_hop_search(
    *,
    tenant_id: uuid.UUID,
    queries: list[str],
    category_id: uuid.UUID | None = None,
    on_status: StatusHook | None = None,
) -> tuple[SearchResult, list[dict]]:
    """Returns the merged result plus a per-hop summary for the trace."""
    # Single hop is the common case: no merge, and it reads like the old path.
    if len(queries) <= 1:
        query = queries[0] if queries else ""
        _, result = await _one_hop(
            tenant_id, query, category_id, settings.retrieval_top_k, on_status
        )
        hop = {
            "query": query,
            "abstain": result.abstain,
            "best_dense": round(result.best_dense, 3),
            "passages": len(result.chunks),
        }
        return result, [hop]

    # Several hops, in parallel -- each keeps its own top few so every sub-question is
    # represented in the merged context.
    per_hop = settings.multihop_per_hop
    # Emit the reranking beat once for the whole parallel batch, rather than per hop
    # (which would fire several concurrent identical statuses).
    if on_status is not None:
        await on_status("reranking", "Selecting the most relevant passages")
    hops = await asyncio.gather(
        *(_one_hop(tenant_id, q, category_id, per_hop) for q in queries)
    )

    # Merge, de-duplicating by chunk: a passage that answers two sub-queries appears once,
    # keeping its best relevance score.
    merged: dict[uuid.UUID, RetrievedChunk] = {}
    for _q, res in hops:
        for c in res.chunks:
            existing = merged.get(c.chunk_id)
            if existing is None or (c.rerank_score or c.rrf) > (
                existing.rerank_score or existing.rrf
            ):
                merged[c.chunk_id] = c

    chunks = sorted(
        merged.values(), key=lambda c: (c.rerank_score if c.rerank_score is not None else c.rrf), reverse=True
    )[: settings.multihop_max_context]

    best_dense = max((res.best_dense for _q, res in hops), default=0.0)
    best_lexical = max((res.best_lexical for _q, res in hops), default=0.0)
    # Refuse only if EVERY hop came up empty. If any hop found real evidence, we answer
    # -- and the grounding rules already tell the model to say what the sources don't cover.
    abstain = all(res.abstain for _q, res in hops)
    reranked = any(res.reranked for _q, res in hops)

    merged_result = SearchResult(
        chunks=chunks,
        abstain=abstain,
        best_dense=best_dense,
        best_lexical=best_lexical,
        reranked=reranked,
    )
    hop_summaries = [
        {
            "query": q,
            "abstain": res.abstain,
            "best_dense": round(res.best_dense, 3),
            "passages": len(res.chunks),
        }
        for q, res in hops
    ]
    return merged_result, hop_summaries
