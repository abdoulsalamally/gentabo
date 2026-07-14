"""Measure retrieval quality and tune the abstention floor.

Without this, chunk sizes and thresholds get tuned by vibes. Two things are being
measured, and they trade off against each other:

  RECALL      -- for answerable questions, did the right document reach Claude?
                 If the source never gets retrieved, no amount of prompting saves you.
  ABSTENTION  -- for unanswerable questions, did we correctly refuse?
                 And, just as important: did we WRONGLY refuse an answerable one?

Raising the dense floor buys honesty and costs helpfulness. This script prints the
whole curve so the choice is made with evidence rather than by feel.

Usage:
    python -m scripts.eval_retrieval evals/example.jsonl
    python -m scripts.eval_retrieval evals/example.jsonl --tenant "My Organization"

Each line of the JSONL is:
    {"question": "how often do I get a new laptop?", "expect": "handbook.docx"}
    {"question": "what is the capital of France?",   "expect": null}

`expect` is the filename that should be retrieved; null means the corpus cannot
answer it and the assistant is expected to say so.
"""

from __future__ import annotations

import argparse
import asyncio
import json
from pathlib import Path

from sqlalchemy import select

from app.config import settings
from app.db import SessionLocal, engine
from app.models import Tenant
from app.retrieval.search import hybrid_search

SWEEP = [0.15, 0.20, 0.25, 0.30, 0.35, 0.40, 0.45, 0.50]


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("dataset", type=Path)
    parser.add_argument("--tenant", help="Tenant name. Defaults to the only tenant.")
    parser.add_argument("--top-k", type=int, default=settings.retrieval_top_k)
    args = parser.parse_args()

    cases = [
        json.loads(line)
        for line in args.dataset.read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.lstrip().startswith("//")
    ]

    async with SessionLocal() as session:
        tenants = (await session.execute(select(Tenant))).scalars().all()
        if args.tenant:
            tenant = next((t for t in tenants if t.name == args.tenant), None)
        elif len(tenants) == 1:
            tenant = tenants[0]
        else:
            raise SystemExit(f"Specify --tenant, one of: {[t.name for t in tenants]}")
        if tenant is None:
            raise SystemExit(f"No tenant named {args.tenant!r}")

        print(f"tenant: {tenant.name}   cases: {len(cases)}   top_k: {args.top_k}")
        print(
            f"floors: dense={settings.retrieval_dense_floor} "
            f"lexical={settings.retrieval_lexical_floor}\n"
        )

        rows = []
        for case in cases:
            question, expect = case["question"], case.get("expect")
            # Retrieve without abstaining so we can measure recall and sweep the
            # floor independently -- abstention is applied afterwards, in analysis.
            result = await hybrid_search(
                session, tenant_id=tenant.id, query=question, top_k=args.top_k
            )
            files = [c.filename for c in result.chunks]
            # `result.chunks` is empty when it abstained; re-derive the hit from the
            # scores so a wrongly-abstained case still reports whether recall existed.
            hit = expect in files if expect else None
            rows.append(
                {
                    "question": question,
                    "expect": expect,
                    "hit": hit,
                    "abstained": result.abstain,
                    "best_dense": result.best_dense,
                    "best_lexical": result.best_lexical,
                    "files": files,
                }
            )

        answerable = [r for r in rows if r["expect"]]
        unanswerable = [r for r in rows if not r["expect"]]

        print("=" * 78)
        print("PER-CASE")
        print("=" * 78)
        for r in rows:
            if r["expect"]:
                mark = "OK  " if r["hit"] else "MISS"
                if r["abstained"]:
                    mark = "REFUSED(!)"
                detail = f"expected {r['expect']}"
            else:
                mark = "OK  " if r["abstained"] else "ANSWERED(!)"
                detail = "expected refusal"
            print(
                f"  {mark:<11} dense={r['best_dense']:.3f} lex={r['best_lexical']:.3f}  "
                f"{r['question'][:52]:<54} {detail}"
            )

        print()
        print("=" * 78)
        print("SUMMARY")
        print("=" * 78)
        if answerable:
            recalled = sum(1 for r in answerable if r["hit"])
            refused = sum(1 for r in answerable if r["abstained"])
            print(f"  recall@{args.top_k:<2}            {recalled}/{len(answerable)} "
                  f"({recalled / len(answerable):.0%})  <- did the source reach Claude?")
            print(f"  wrongly refused      {refused}/{len(answerable)} "
                  f"({refused / len(answerable):.0%})  <- answerable, but we said 'I don't know'")
        if unanswerable:
            correct = sum(1 for r in unanswerable if r["abstained"])
            print(f"  correctly refused    {correct}/{len(unanswerable)} "
                  f"({correct / len(unanswerable):.0%})  <- the honesty guarantee")
            leaked = [r for r in unanswerable if not r["abstained"]]
            for r in leaked:
                print(f"      LEAK: '{r['question'][:50]}' dense={r['best_dense']:.3f} "
                      f"-- would have answered from {r['files'][:2]}")

        if answerable and unanswerable:
            print()
            print("=" * 78)
            print("DENSE FLOOR SWEEP  (lexical floor held at "
                  f"{settings.retrieval_lexical_floor})")
            print("=" * 78)
            print(f"  {'floor':<8} {'answered ok':<14} {'wrongly refused':<18} {'correctly refused'}")
            for floor in SWEEP:
                def abstains(r: dict, f: float = floor) -> bool:
                    return (
                        r["best_dense"] < f
                        and r["best_lexical"] < settings.retrieval_lexical_floor
                    )

                ok = sum(1 for r in answerable if not abstains(r) and r["hit"])
                bad_refuse = sum(1 for r in answerable if abstains(r))
                good_refuse = sum(1 for r in unanswerable if abstains(r))
                flag = "  <- current" if abs(floor - settings.retrieval_dense_floor) < 1e-9 else ""
                print(
                    f"  {floor:<8.2f} {ok}/{len(answerable):<12} {bad_refuse}/{len(answerable):<16} "
                    f"{good_refuse}/{len(unanswerable)}{flag}"
                )
            print(
                "\n  Pick the highest floor that still refuses everything unanswerable\n"
                "  without wrongly refusing anything answerable. If no such floor exists,\n"
                "  the two populations overlap -- fix retrieval (chunking) before tuning."
            )

    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
