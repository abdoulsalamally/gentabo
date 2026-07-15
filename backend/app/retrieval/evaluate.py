"""Retrieval evaluation, as a callable the admin UI drives.

This is the promotion of scripts/eval_retrieval.py into the product. It answers the
question a buyer actually asks -- "how do I know it's accurate on MY documents?" -- with
numbers instead of a promise, and it tunes the abstention floor against real data rather
than a guess.

Two failure modes are measured, because they trade off against each other:

  recall           for answerable questions, did the right document reach the model?
  wrongly refused  answerable, but we said "I couldn't find that"  (floor too high)
  correctly refused unanswerable, and we said so                   (the honesty win)

Raising the dense floor buys honesty and costs helpfulness. The sweep prints the whole
curve so the choice is made with evidence, and recommends the floor with the most margin
on both sides.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.retrieval.search import hybrid_search

SWEEP = [0.15, 0.20, 0.25, 0.30, 0.35, 0.40, 0.45, 0.50, 0.55]


@dataclass(slots=True)
class Case:
    question: str
    expect: str | None  # a filename that should be retrieved, or None if unanswerable


@dataclass(slots=True)
class CaseResult:
    question: str
    expect: str | None
    hit: bool | None  # for answerable cases: was `expect` retrieved?
    abstained: bool  # at the CURRENT configured floors
    best_dense: float
    best_lexical: float
    retrieved: list[str]


def _abstains_at(r: CaseResult, dense_floor: float) -> bool:
    # Mirror the real rule (search.py): abstain only when BOTH arms are weak.
    return r.best_dense < dense_floor and r.best_lexical < settings.retrieval_lexical_floor


async def run_eval(
    session: AsyncSession, *, tenant_id: uuid.UUID, cases: list[Case], top_k: int
) -> dict:
    rows: list[CaseResult] = []
    for case in cases:
        # No rerank: we are measuring retrieval + the abstain decision, both pre-rerank,
        # and this keeps a 50-question run from making 50 LLM rerank calls.
        result = await hybrid_search(
            session,
            tenant_id=tenant_id,
            query=case.question,
            top_k=top_k,
            apply_rerank=False,
        )
        retrieved = [c.filename for c in result.chunks]
        rows.append(
            CaseResult(
                question=case.question,
                expect=case.expect,
                hit=(case.expect in retrieved) if case.expect else None,
                abstained=result.abstain,
                best_dense=result.best_dense,
                best_lexical=result.best_lexical,
                retrieved=retrieved,
            )
        )

    answerable = [r for r in rows if r.expect]
    unanswerable = [r for r in rows if not r.expect]

    recalled = sum(1 for r in answerable if r.hit)
    wrongly_refused = sum(1 for r in answerable if r.abstained)
    correctly_refused = sum(1 for r in unanswerable if r.abstained)

    # --- dense-floor sweep ---
    sweep = []
    for f in SWEEP:
        answered_ok = sum(1 for r in answerable if not _abstains_at(r, f) and r.hit)
        bad = sum(1 for r in answerable if _abstains_at(r, f))
        good = sum(1 for r in unanswerable if _abstains_at(r, f))
        sweep.append(
            {
                "floor": f,
                "answered_ok": answered_ok,
                "wrongly_refused": bad,
                "correctly_refused": good,
                "is_current": abs(f - settings.retrieval_dense_floor) < 1e-9,
            }
        )

    return {
        "counts": {
            "total": len(rows),
            "answerable": len(answerable),
            "unanswerable": len(unanswerable),
        },
        "current_floor": settings.retrieval_dense_floor,
        "lexical_floor": settings.retrieval_lexical_floor,
        "metrics": {
            "recall": _pct(recalled, len(answerable)),
            "recall_n": recalled,
            "wrongly_refused": _pct(wrongly_refused, len(answerable)),
            "wrongly_refused_n": wrongly_refused,
            "correctly_refused": _pct(correctly_refused, len(unanswerable)),
            "correctly_refused_n": correctly_refused,
        },
        "recommended_floor": _recommend(sweep, unanswerable),
        "sweep": sweep,
        "cases": [
            {
                "question": r.question,
                "expect": r.expect,
                "hit": r.hit,
                "abstained": r.abstained,
                "best_dense": round(r.best_dense, 3),
                "best_lexical": round(r.best_lexical, 3),
                "retrieved": r.retrieved,
                # A per-case verdict the UI colours: ok / miss / wrongly-refused / leaked
                "verdict": _verdict(r),
            }
            for r in rows
        ],
    }


def _verdict(r: CaseResult) -> str:
    if r.expect:
        if r.abstained:
            return "wrongly_refused"
        return "ok" if r.hit else "miss"
    return "ok" if r.abstained else "leaked"


def _pct(n: int, total: int) -> float:
    return round(n / total, 3) if total else 0.0


def _recommend(sweep: list[dict], unanswerable: list) -> float | None:
    """The highest-margin floor: refuses everything unanswerable, refuses nothing answerable.

    Among floors that wrongly refuse nothing, take those achieving the most correct
    refusals, then return the midpoint of that band -- the value furthest from both
    failure edges. None if no floor separates the two populations (their score ranges
    overlap, which means retrieval, not the threshold, is the thing to fix).
    """
    safe = [s for s in sweep if s["wrongly_refused"] == 0]
    if not safe or not unanswerable:
        return None
    best_correct = max(s["correctly_refused"] for s in safe)
    band = [s["floor"] for s in safe if s["correctly_refused"] == best_correct]
    return round((min(band) + max(band)) / 2, 2)
