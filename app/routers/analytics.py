"""Usage analytics for admins.

The point of this is not vanity metrics. The two questions an admin actually needs
answered are:

  "What are people asking that we can't answer?"  -> the content-gap report. Every
  refusal is logged with the question that caused it; grouped and counted, it is a
  precise list of documents to go and add. This is the most valuable screen in the app
  for an admin, and it falls straight out of the abstention flag we already store.

  "Which documents are earning their keep?"  -> most-cited documents, and the mirror
  image: ready documents that have never been cited, which are candidates to remove.

Everything is tenant-scoped through the conversations join (messages carry no tenant of
their own), and time-bounded. No new tables -- it reads what chat already persists.
"""

from __future__ import annotations

from fastapi import APIRouter, Query
from sqlalchemy import text

from app.deps import AdminUser, Repo

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


@router.get("")
async def analytics(
    admin: AdminUser,
    repo: Repo,
    days: int = Query(default=30, ge=1, le=365),
) -> dict:
    tenant_id = str(repo.tenant_id)
    p = {"t": tenant_id, "days": days}

    # --- headline counts ---
    summary = (
        await repo.session.execute(
            text(
                """
                SELECT
                  count(*) FILTER (WHERE m.role = 'user') AS questions,
                  count(*) FILTER (WHERE m.role = 'assistant' AND NOT m.abstained) AS answered,
                  count(*) FILTER (WHERE m.role = 'assistant' AND m.abstained) AS refused,
                  count(DISTINCT c.user_id) AS active_users
                FROM messages m
                JOIN conversations c ON c.id = m.conversation_id
                WHERE c.tenant_id = CAST(:t AS uuid)
                  AND m.created_at >= now() - make_interval(days => :days)
                """
            ),
            p,
        )
    ).one()

    answered = summary.answered or 0
    refused = summary.refused or 0
    responses = answered + refused
    abstention_rate = round(refused / responses, 3) if responses else 0.0

    # --- per-day series (gaps filled, so the chart has no holes) ---
    series = (
        await repo.session.execute(
            text(
                """
                WITH days AS (
                  SELECT generate_series(
                    date_trunc('day', now() - make_interval(days => :days - 1)),
                    date_trunc('day', now()),
                    interval '1 day'
                  ) AS day
                ),
                agg AS (
                  SELECT date_trunc('day', m.created_at) AS day,
                    count(*) FILTER (WHERE m.role = 'user') AS questions,
                    count(*) FILTER (WHERE m.role = 'assistant' AND m.abstained) AS refused
                  FROM messages m
                  JOIN conversations c ON c.id = m.conversation_id
                  WHERE c.tenant_id = CAST(:t AS uuid)
                    AND m.created_at >= date_trunc('day', now() - make_interval(days => :days - 1))
                  GROUP BY 1
                )
                SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
                       COALESCE(a.questions, 0) AS questions,
                       COALESCE(a.refused, 0) AS refused
                FROM days d LEFT JOIN agg a ON a.day = d.day
                ORDER BY d.day
                """
            ),
            p,
        )
    ).all()

    # --- most-cited documents (answers that used each) ---
    top_docs = (
        await repo.session.execute(
            text(
                """
                SELECT mc.document_id, mc.source_filename,
                       count(DISTINCT mc.message_id) AS answers
                FROM message_citations mc
                JOIN messages m ON m.id = mc.message_id
                JOIN conversations c ON c.id = m.conversation_id
                WHERE c.tenant_id = CAST(:t AS uuid)
                  AND mc.document_id IS NOT NULL
                  AND m.created_at >= now() - make_interval(days => :days)
                GROUP BY mc.document_id, mc.source_filename
                ORDER BY answers DESC
                LIMIT 8
                """
            ),
            p,
        )
    ).all()

    # --- ready documents never cited (all-time): dead weight to review ---
    unused = (
        await repo.session.execute(
            text(
                """
                SELECT d.id, d.filename
                FROM documents d
                WHERE d.tenant_id = CAST(:t AS uuid)
                  AND d.status = 'ready'
                  AND NOT EXISTS (
                    SELECT 1 FROM message_citations mc WHERE mc.document_id = d.id
                  )
                ORDER BY d.created_at DESC
                LIMIT 20
                """
            ),
            {"t": tenant_id},
        )
    ).all()

    # --- satisfaction: thumbs up/down on answers ---
    fb = (
        await repo.session.execute(
            text(
                """
                SELECT
                  count(*) FILTER (WHERE m.rating = 'up') AS up,
                  count(*) FILTER (WHERE m.rating = 'down') AS down
                FROM messages m
                JOIN conversations c ON c.id = m.conversation_id
                WHERE c.tenant_id = CAST(:t AS uuid)
                  AND m.role = 'assistant'
                  AND m.created_at >= now() - make_interval(days => :days)
                """
            ),
            p,
        )
    ).one()
    up = fb.up or 0
    down = fb.down or 0
    rated = up + down
    satisfaction = round(up / rated, 3) if rated else None

    # --- disliked answers: quality failures the assistant did NOT refuse ---
    # The mirror of content gaps. A refusal is caught by the abstention flag; a bad answer
    # that was confidently given is invisible without this. Each is paired with its
    # question so an admin can go and look.
    disliked = (
        await repo.session.execute(
            text(
                """
                SELECT a.id, a.content,
                  to_char(a.created_at, 'YYYY-MM-DD') AS at,
                  (SELECT u.content FROM messages u
                   WHERE u.conversation_id = a.conversation_id
                     AND u.role = 'user' AND u.created_at <= a.created_at
                   ORDER BY u.created_at DESC LIMIT 1) AS question
                FROM messages a
                JOIN conversations c ON c.id = a.conversation_id
                WHERE c.tenant_id = CAST(:t AS uuid)
                  AND a.role = 'assistant' AND a.rating = 'down'
                  AND a.created_at >= now() - make_interval(days => :days)
                ORDER BY a.created_at DESC
                LIMIT 15
                """
            ),
            p,
        )
    ).all()

    # --- content gaps: the questions that got refused, grouped ---
    gaps = (
        await repo.session.execute(
            text(
                """
                WITH refused AS (
                  SELECT a.created_at,
                    (SELECT u.content FROM messages u
                     WHERE u.conversation_id = a.conversation_id
                       AND u.role = 'user' AND u.created_at <= a.created_at
                     ORDER BY u.created_at DESC LIMIT 1) AS question
                  FROM messages a
                  JOIN conversations c ON c.id = a.conversation_id
                  WHERE c.tenant_id = CAST(:t AS uuid)
                    AND a.role = 'assistant' AND a.abstained
                    AND a.created_at >= now() - make_interval(days => :days)
                )
                SELECT (array_agg(question ORDER BY created_at DESC))[1] AS question,
                       count(*) AS times,
                       to_char(max(created_at), 'YYYY-MM-DD') AS last_at
                FROM refused
                WHERE question IS NOT NULL
                GROUP BY lower(question)
                ORDER BY times DESC, max(created_at) DESC
                LIMIT 15
                """
            ),
            p,
        )
    ).all()

    return {
        "days": days,
        "summary": {
            "questions": summary.questions or 0,
            "answered": answered,
            "refused": refused,
            "abstention_rate": abstention_rate,
            "active_users": summary.active_users or 0,
            "thumbs_up": up,
            "thumbs_down": down,
            "satisfaction": satisfaction,  # None when nothing has been rated
        },
        "disliked_answers": [
            {
                "message_id": str(r.id),
                "question": r.question,
                "answer": (r.content[:240] + ("…" if len(r.content) > 240 else "")),
                "at": r.at,
            }
            for r in disliked
        ],
        "series": [
            {"day": r.day, "questions": r.questions, "refused": r.refused} for r in series
        ],
        "top_documents": [
            {"document_id": str(r.document_id), "filename": r.source_filename, "answers": r.answers}
            for r in top_docs
        ],
        "unused_documents": [
            {"document_id": str(r.id), "filename": r.filename} for r in unused
        ],
        "content_gaps": [
            {"question": r.question, "times": r.times, "last_at": r.last_at} for r in gaps
        ],
    }
