"""Hybrid retrieval, and the decision to abstain.

Two searches run against the same chunks:

  dense    -- pgvector cosine over the embedding. Finds meaning: "how often do I
              get a new laptop" matches a table that never says "how often".
  lexical  -- Postgres full-text over the generated tsvector. Finds exact terms:
              product codes, surnames, error strings, acronyms -- precisely where
              embeddings are weakest.

Their rankings are fused with Reciprocal Rank Fusion.

THE IMPORTANT PART -- ranking and abstention use different signals.

RRF scores depend only on *rank*, never on *relevance*. The top chunk scores
1/(60+1) whether its cosine similarity is 0.57 or 0.07, because it is rank 1
either way. A question with no answer anywhere in the corpus still produces a
rank-1 chunk with a perfectly healthy-looking RRF score. Gate abstention on RRF
and the assistant will confidently answer questions about the capital of France
from an employee handbook.

So RRF decides the ORDER, and the calibrated similarity scores decide WHETHER WE
ANSWER AT ALL. We abstain only when both signals are weak: dense similarity below
its floor AND lexical rank below its floor. Requiring both to be weak keeps a
question that is phrased oddly but hits an exact keyword from being refused.
"""

from __future__ import annotations

import asyncio
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

# A hook the caller can pass to be notified as retrieval moves between stages, so a UI
# can narrate progress. It receives (stage_id, human_label).
StatusHook = Callable[[str, str], Awaitable[None]]

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db import engine
from app.ingest.embeddings import embed_query
from app.models import Chunk, Document
from app.retrieval.query import to_tsquery_string
from app.retrieval.rerank import rerank_scores

RRF_K = 60  # standard damping constant; larger = flatter contribution from top ranks

TRACE_SNIPPET_CHARS = 320


def result_trace(result: "SearchResult") -> dict:
    """A compact, user-facing view of how an answer was retrieved.

    Feeds the "why this answer" panel in chat and the admin preview. It is the visible
    proof of "traceable": the passages that were considered, their scores, and the
    abstain decision with its reason.
    """
    return {
        "abstain": result.abstain,
        "reason": result.reason,
        "reranked": result.reranked,
        "best_dense": round(result.best_dense, 3),
        "best_lexical": round(result.best_lexical, 3),
        "dense_floor": settings.retrieval_dense_floor,
        "lexical_floor": settings.retrieval_lexical_floor,
        "passages": [
            {
                "filename": c.filename,
                "page_no": c.page_no,
                "document_id": str(c.document_id),
                "dense_sim": round(c.dense_sim, 3),
                "lexical_score": round(c.lexical_score, 3),
                "rerank_score": None if c.rerank_score is None else round(c.rerank_score, 3),
                "snippet": " ".join(c.content.split())[:TRACE_SNIPPET_CHARS],
            }
            for c in result.chunks
        ],
    }


@dataclass(slots=True)
class RetrievedChunk:
    chunk_id: uuid.UUID
    document_id: uuid.UUID
    filename: str
    page_no: int | None
    content: str
    dense_sim: float  # cosine similarity, 0..1 -- calibrated, comparable across queries
    lexical_score: float  # ts_rank_cd -- unbounded but small
    rrf: float  # fusion score -- ordering only, NOT a relevance measure
    rerank_score: float | None = None  # 0..1 relevance from the reranker; None if it didn't run


@dataclass(slots=True)
class SearchResult:
    chunks: list[RetrievedChunk]
    abstain: bool
    best_dense: float
    best_lexical: float
    reranked: bool = False

    @property
    def reason(self) -> str:
        if not self.abstain:
            return "grounded"
        return (
            f"no chunk cleared the relevance floor "
            f"(best dense {self.best_dense:.3f} < {settings.retrieval_dense_floor}, "
            f"best lexical {self.best_lexical:.3f} < {settings.retrieval_lexical_floor})"
        )


# The ::uuid casts are load-bearing. Without them Postgres cannot infer the type of
# the category parameter when it is NULL (the common "no category filter" case) and
# fails the whole query with AmbiguousParameterError.
# to_tsquery, not plainto_tsquery: the query string is built by app.retrieval.query,
# which strips stopwords and ORs the remaining terms. plainto_tsquery would AND them,
# and against a stopword-less 'simple' index that matches nothing (see query.py).
#
# The config here ('simple') must match the one the tsv column is generated with
# (migration 0002). A mismatch returns no rows -- silently, with no error.
_LEXICAL_SQL = text(
    """
    SELECT c.id,
           ts_rank_cd(c.tsv, to_tsquery('simple', :tsq)) AS score
    FROM chunks c
    JOIN documents d ON d.id = c.document_id
    WHERE c.tenant_id = CAST(:tenant_id AS uuid)
      AND d.status = 'ready'
      AND (CAST(:category_id AS uuid) IS NULL OR d.category_id = CAST(:category_id AS uuid))
      AND c.tsv @@ to_tsquery('simple', :tsq)
    ORDER BY score DESC
    LIMIT :limit
    """
)


async def _run_lexical(
    query: str, tenant_id: uuid.UUID, category_id: uuid.UUID | None, limit: int
) -> list[Any]:
    """Own connection, so it can run concurrently with the embedding call.

    An AsyncSession is not safe for concurrent use, so this deliberately does not
    borrow the caller's -- it takes its own connection from the pool.
    """
    tsq = to_tsquery_string(query)
    if not tsq:  # question was entirely stopwords; no lexical signal to find
        return []

    async with engine.connect() as conn:
        result = await conn.execute(
            _LEXICAL_SQL,
            {"tsq": tsq, "tenant_id": tenant_id, "category_id": category_id, "limit": limit},
        )
        return list(result.all())


async def hybrid_search(
    session: AsyncSession,
    *,
    tenant_id: uuid.UUID,
    query: str,
    category_id: uuid.UUID | None = None,
    top_k: int | None = None,
    apply_rerank: bool = True,
    on_status: StatusHook | None = None,
) -> SearchResult:
    # apply_rerank lets the evaluation harness turn reranking off: eval measures
    # retrieval recall and the abstain decision, both of which are pre-rerank, and it
    # would otherwise pay for an LLM rerank call on every question in the set.
    top_k = top_k or settings.retrieval_top_k
    candidates = settings.retrieval_candidates
    use_rerank = apply_rerank and settings.rerank_enabled

    query = query.strip()
    if not query:
        return SearchResult(chunks=[], abstain=True, best_dense=0.0, best_lexical=0.0)

    # The lexical search needs no embedding, so start it immediately and let it run
    # underneath the OpenAI round trip rather than after it. Against a distant
    # database every avoided round trip is worth ~400ms of user-visible latency.
    lexical_task = asyncio.create_task(
        _run_lexical(query, tenant_id, category_id, candidates)
    )

    try:
        vector = await embed_query(query)
    except Exception:
        lexical_task.cancel()
        raise

    distance = Chunk.embedding.cosine_distance(vector)
    dense_stmt = (
        select(Chunk.id, (1 - distance).label("sim"))
        .join(Document, Chunk.document_id == Document.id)
        .where(Chunk.tenant_id == tenant_id, Document.status == "ready")
        .order_by(distance)
        .limit(candidates)
    )
    if category_id is not None:
        dense_stmt = dense_stmt.where(Document.category_id == category_id)

    dense_rows = (await session.execute(dense_stmt)).all()
    lexical_rows = await lexical_task

    if not dense_rows and not lexical_rows:
        return SearchResult(chunks=[], abstain=True, best_dense=0.0, best_lexical=0.0)

    dense_sims = {row.id: float(row.sim) for row in dense_rows}
    lexical_scores = {row.id: float(row.score) for row in lexical_rows}

    # --- abstain? (BEFORE any reranking) --------------------------------------
    # Measured across ALL candidates, not just the shortlist: the question is "does
    # this corpus contain anything relevant", not "is the shortlist good".
    #
    # This decision is made on dense + lexical alone, which are pure retrieval signals
    # that cost no model call. The reranker is an LLM, so running it before this point
    # would break the core guarantee: no model runs when we refuse. Abstain first,
    # rerank second, and only when we are actually going to answer.
    best_dense = max(dense_sims.values(), default=0.0)
    best_lexical = max(lexical_scores.values(), default=0.0)
    abstain = (
        best_dense < settings.retrieval_dense_floor
        and best_lexical < settings.retrieval_lexical_floor
    )

    # --- fuse ---
    rrf: dict[uuid.UUID, float] = {}
    for rank, row in enumerate(dense_rows, start=1):
        rrf[row.id] = rrf.get(row.id, 0.0) + 1.0 / (RRF_K + rank)
    for rank, row in enumerate(lexical_rows, start=1):
        rrf[row.id] = rrf.get(row.id, 0.0) + 1.0 / (RRF_K + rank)

    # When answering, fuse to a wider shortlist and let the reranker pick the final
    # top_k from it. When abstaining, there is nothing to rerank, so top_k is enough.
    shortlist_n = settings.rerank_input if (not abstain and use_rerank) else top_k
    ordered = sorted(rrf.items(), key=lambda kv: kv[1], reverse=True)[:shortlist_n]
    chunk_ids = [cid for cid, _ in ordered]

    meta = (
        await session.execute(
            select(Chunk.id, Chunk.document_id, Chunk.page_no, Chunk.content, Document.filename)
            .join(Document, Chunk.document_id == Document.id)
            .where(Chunk.id.in_(chunk_ids))
        )
    ).all()
    by_id = {row.id: row for row in meta}

    chunks = [
        RetrievedChunk(
            chunk_id=cid,
            document_id=by_id[cid].document_id,
            filename=by_id[cid].filename,
            page_no=by_id[cid].page_no,
            content=by_id[cid].content,
            dense_sim=dense_sims.get(cid, 0.0),
            lexical_score=lexical_scores.get(cid, 0.0),
            rrf=score,
        )
        for cid, score in ordered
        if cid in by_id
    ]

    reranked = False
    if not abstain and use_rerank and len(chunks) > 1:
        if on_status is not None:
            await on_status("reranking", "Selecting the most relevant passages")
        scores = await rerank_scores(query, [c.content for c in chunks])
        if scores is not None:
            for chunk, s in zip(chunks, scores, strict=True):
                chunk.rerank_score = s
            chunks.sort(key=lambda c: c.rerank_score or 0.0, reverse=True)
            reranked = True

    # Trim to the final top_k. After reranking these are the best by relevance; without
    # it, the best by RRF. `chunks` stays populated even when abstaining, so the admin
    # preview and the eval sweep can see what retrieval *would* have used -- the only
    # way to tell a correct refusal from an over-tight threshold.
    chunks = chunks[:top_k]

    return SearchResult(
        chunks=chunks,
        abstain=abstain,
        best_dense=best_dense,
        best_lexical=best_lexical,
        reranked=reranked,
    )
