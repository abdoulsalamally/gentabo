# RAG Chat Assistant

A multi-tenant RAG chat assistant that answers **only** from uploaded documents
(PDF / Word / PowerPoint / text) and says *"I don't have that in my knowledge base"*
when the answer isn't there.

For production, deploy the frontend to Vercel and the API to Dokploy; see
[DEPLOY.md](./DEPLOY.md) for the separate setup.

- Chat UI, ChatGPT-style, desktop + mobile
- Admin area: documents, categories, users, and the assistant's voice
- Answers carry **citations back to the exact sentence** in the source file

## Stack

| | |
|---|---|
| API | FastAPI (Python 3.14), SQLAlchemy 2 async, Alembic |
| Database | Postgres + pgvector (Neon) |
| Retrieval | Hybrid: pgvector cosine + Postgres full-text, fused with RRF |
| Embeddings | OpenAI `text-embedding-3-large` @ 1536 dims |
| Generation | OpenAI by default; automatically uses Anthropic when an Anthropic key is configured |
| Frontend | React + Vite + TypeScript + Tailwind |

## Answer providers

OpenAI is the default for answers and is always required for embeddings and retrieval.
When a tenant configures an Anthropic key in Settings, Claude is automatically used for
answers; no provider selection is needed. If the Anthropic key is absent, answers use
OpenAI.

**The abstention guarantee does not depend on the provider.** Retrieval refuses
unanswerable questions before any model is called, so no model swap can weaken it.

**Citation fidelity does depend on the provider**, and this is the real tradeoff:

| | Citations |
|---|---|
| **Anthropic** | Native API citations. Chunks are passed as document blocks with citations enabled; the API returns verified spans with exact source offsets. It produces them *from the source text*, so a citation cannot point at text that isn't there. `verified: true` |
| **OpenAI** | No citation mechanism for context you retrieved yourself — their annotations only come from their own hosted vector store. The model writes `[1]`/`[2]` markers; we parse and range-check them. We can confirm a marker points at a real chunk, but **not** that the chunk supports the sentence. `verified: false` |

The API reports `verified_citations` on every response so the UI can be honest about
which kind the user is looking at, rather than presenting a model's claim as a fact.

Embeddings are always OpenAI (Anthropic has no embeddings endpoint), so an OpenAI key
must be available even when Claude is active for answers. Tenant admins can configure
API keys from Settings; tenant keys are encrypted in the database with the stable
`CREDENTIAL_ENCRYPTION_KEY` configured on the backend.
Server-level `OPENAI_API_KEY` and `ANTHROPIC_API_KEY` can optionally be used as shared
fallback credentials. See [DEPLOY.md](./DEPLOY.md) for key setup.
Provider errors are shown as actionable messages in chat; raw provider responses and
API-key fragments are not sent to users or written into provider-error logs.

## Two decisions worth knowing about

**Abstention is enforced before the model is called.** If nothing retrieved clears
the relevance floor, the API returns the tenant's abstention message without ever
reaching Claude. Prompting alone does not produce honest "I don't know" behavior —
a model handed weak context will synthesize a plausible answer from it. The score
floor is the layer that actually works; the prompt and the citation-coverage check
are backup.

**Ranking and abstention use different signals, deliberately.** Retrieval fuses a
vector search and a full-text search with Reciprocal Rank Fusion — but RRF scores
encode *rank*, not *relevance*. The top chunk scores the same whether it is a
perfect match or the best of a hopeless lot, because it is rank 1 either way.
Measured on the test corpus: an unanswerable question ("what is our parental leave
policy?") and a strongly answerable one ("how quickly must tier 1 escalate?")
produce an **identical top RRF score of 0.0164**. Their cosine similarities are
0.276 and 0.683.

So RRF decides the order, and calibrated cosine similarity decides whether we answer
at all. Gate abstention on the fused score and the honesty guarantee silently dies.

**The admin edits a voice prompt, not the system prompt.** The final system prompt
is composed at request time:

    grounding + citation rules (in code, not editable)
    + tenant.voice_prompt        (the admin's field: tone, persona, style)
    + retrieved context framing

If admins owned the whole system prompt, one of them would eventually paste in a
style guide, drop the grounding rules, and the abstention behavior would die
silently. The admin gets the knob that matters and cannot break the safety property.

## Embedding dimension is a schema fact

`text-embedding-3-large` emits 3072 dimensions, but pgvector **cannot HNSW-index a
`vector` wider than 2000**. The v3 models are Matryoshka-trained, so we request
1536 dimensions at embed time and index that directly. Changing this number means
a migration, not a config edit.

## Multilingual corpora

The corpus is not assumed to be English, and this had real consequences.

**Full-text search is language-neutral.** The `tsvector` was originally built with
Postgres's `english` configuration. On a French document that is not merely
suboptimal — it is broken: searching for `certifications qualite` matched **0**
chunks under `english` and **1** under `french`. Half of hybrid retrieval was
silently contributing nothing. The index now uses `simple` + `unaccent` (migration
0002), which tokenizes without stemming and folds accents, so it works in any
language.

**The query is built by hand, not by `plainto_tsquery`.** `plainto_tsquery` ANDs
every term, and `simple` has no stopword list — so `"Quelles certifications
avez-vous ?"` became `quelles & certifications & avez & vous`, requiring a chunk to
contain all four. Nothing matched, and every lexical score came back `0.000`.
`app/retrieval/query.py` strips stopwords (a small EN/FR list) and ORs the rest, so a
chunk matching `certifications` ranks instead of being rejected for lacking `avez`.

**Cross-language questions rely on the lexical arm.** Asking *"What certifications do
you have?"* of a French document scores only **0.187** dense — below the floor. It is
answered anyway, because the lexical arm scores 0.200 ("certifications" is spelled the
same in both languages). This is why abstention requires **both** arms to be weak.
Users still get the best results asking in the document's own language.

## Tuning retrieval

The abstention floor cannot be guessed; it depends on how your documents are
written. `scripts/eval_retrieval.py` measures both failure modes and sweeps the
threshold so the choice is made with evidence:

```powershell
cd backend
.\.venv\Scripts\python.exe -m scripts.eval_retrieval evals\example.jsonl
```

The dataset is one JSON object per line — `expect` is the file that should be
retrieved, or `null` if the corpus genuinely cannot answer it:

```json
{"question": "how often do I get a new laptop?", "expect": "handbook.docx"}
{"question": "what is the capital of France?",   "expect": null}
```

It reports recall (did the source reach Claude?), wrongly-refused (we said "I don't
know" about something we knew), and correctly-refused (the honesty guarantee), then
sweeps the floor so you can pick the value with the most margin on both sides.

`POST /api/retrieval/preview` (admin only) shows exactly what retrieval would feed
Claude for a single query, with all three scores and the abstain decision.

**Current floors are tuned on a small synthetic corpus.** Re-run the sweep once real
documents are loaded — a corpus with adjacent-but-absent topics will narrow the
usable window.

## Setup

Requires Python 3.14 (installed) and a Neon account.
Public organization sign-up also requires SMTP configuration; see [DEPLOY.md](./DEPLOY.md).

```powershell
# 1. Database: create a project at neon.tech, then paste the DIRECT connection
#    string (not the "-pooler" one) into backend\.env as DATABASE_URL.
#    The pooled endpoint runs PgBouncer in transaction mode, which breaks
#    asyncpg's prepared statements.

cd backend

# 2. Dependencies (already done once; repeat only on a fresh clone)
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# 3. Schema
.\.venv\Scripts\alembic.exe upgrade head

# 4. First tenant + admin (there is no self-signup by design)
.\.venv\Scripts\python.exe -m app.seed --tenant "Acme" --email you@acme.com

# 5. Run
.\.venv\Scripts\uvicorn.exe app.main:app --reload
```

API docs at http://localhost:8000/docs, health at `/health`.

Then the frontend, in a second terminal:

```powershell
cd web
npm install     # first time only
npm run dev
```

Open http://localhost:5173. The Vite dev server proxies `/api` to the backend, so
the browser talks to a single origin — no CORS, and no proxy buffering of the SSE
stream.

## Latency

Database round trips dominate, not the model.

Measured against a Neon project in **us-east-1** from Europe: a single trivial API
call took **1.37s**, because one round trip costs ~400ms and a chat turn makes
several. Time to first token was ~5.9s, of which only ~2s was OpenAI.

Three fixes are in the code:

- **Warmup at startup** (`app/main.py`). The TLS handshake to OpenAI (3.3s) and the
  first Neon query (2.5s — the free tier auto-suspends when idle) are both lazy.
  Unwarmed, the *first user to ask a question* pays all of it and concludes the app
  is broken. Now the server pays it at boot.
- **Concurrent retrieval.** The full-text search needs no embedding, so it runs
  underneath the OpenAI embedding call rather than after it.
- **No `pool_pre_ping`.** It issues a `SELECT 1` on every connection checkout — free
  locally, a full round trip against a remote database. `pool_recycle` gives the same
  protection without the per-request cost.

Together: **5.9s → 3.3s** to first token.

**The remaining win is the region, and it is the biggest one.** If your users are in
Europe, a Neon project in `eu-central-1` turns a ~400ms round trip into ~20ms and
should take this well under a second. Moving is cheap: create the project, point
`DATABASE_URL` at it, re-run `alembic upgrade head` and `app.seed`, re-upload the
documents.

## Build status

| Phase | | |
|---|---|---|
| 0 | Scaffold, config, migrations | done |
| 1 | Auth, tenancy, admin user management | done |
| 2 | Ingestion: upload, parse, chunk, embed, categories | done |
| 3 | Hybrid retrieval, score-floor abstention, recall eval | done |
| 4 | Chat: SSE streaming, citations, pluggable LLM provider | done |
| 5 | Admin area: documents, categories, users, voice | done |
| 6 | Frontend: chat UI, citations panel, admin, responsive | done |
| 7 | Deploy | next |
