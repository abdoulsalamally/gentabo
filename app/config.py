from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

# The embedding dimension is a schema-level fact, not a tunable: it is baked into
# the `vector(N)` column and its HNSW index. text-embedding-3-large emits 3072
# dimensions by default, but pgvector cannot HNSW-index a `vector` wider than
# 2000. The v3 models are Matryoshka-trained, so we request 1536 at embed time
# and lose almost nothing in retrieval quality. Changing this requires a migration.
EMBEDDING_DIM = 1536


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    # Required. Paste the Neon connection string verbatim -- db.normalize_database_url
    # handles the driver prefix and the sslmode parameter asyncpg won't accept.
    database_url: str

    jwt_secret: str = "change-me"
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 30
    refresh_token_days: int = 14

    anthropic_api_key: str = ""
    openai_api_key: str = ""
    credential_encryption_key: str = ""

    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from_email: str = ""
    smtp_starttls: bool = True
    smtp_use_ssl: bool = False
    frontend_url: str = ""

    # Fallback for code paths without tenant-scoped provider credentials. Tenant
    # requests use Anthropic when an Anthropic key is configured; otherwise OpenAI.
    #
    # The abstention guarantee does NOT depend on this -- retrieval refuses
    # unanswerable questions before any model is called.
    #
    # Citation fidelity DOES depend on it:
    #   anthropic -- native API citations: verified spans with exact source offsets
    #   openai    -- the model writes [1]/[2] markers; we parse and range-check them,
    #                but cannot verify the cited chunk actually supports the claim
    llm_provider: str = "openai"
    openai_generation_model: str = "gpt-4o"
    anthropic_generation_model: str = "claude-opus-4-8"

    # Embeddings are always OpenAI: Anthropic has no embeddings endpoint, and the
    # index dimension is fixed by the schema regardless of who generates the answers.
    embedding_model: str = "text-embedding-3-large"
    embedding_dim: int = EMBEDDING_DIM

    # OCR, for scanned PDFs and photographed pages. A FALLBACK only -- it runs on a
    # page solely when that page yields no extractable text, so a born-digital
    # document never pays for it.
    ocr_model: str = "gpt-4o"
    ocr_max_pages: int = 40  # a guard against someone uploading a 900-page scan
    ocr_concurrency: int = 2  # bound simultaneous page renders and OCR requests

    # Uploaded originals. In production this MUST point at a mounted volume, or the
    # files vanish on every redeploy and re-ingestion silently breaks.
    storage_dir: str = "./storage"

    # Optional SPA assets; production frontend is hosted separately on Vercel.
    static_dir: str = "./static"

    retrieval_candidates: int = 30  # per search arm, before fusion
    retrieval_top_k: int = 8  # chunks handed to Claude

    # The abstention floors. NOT fused RRF scores -- RRF encodes rank, not
    # relevance, so it cannot tell "best of a bad lot" from "genuinely relevant".
    # These are the calibrated signals.
    #
    # Set from the floor sweep in scripts/eval_retrieval.py against the test corpus:
    # the hardest answerable question scored 0.419, the closest unanswerable one
    # scored 0.276. Any floor in 0.30-0.40 scores perfectly; 0.35 is the midpoint,
    # so it has the most margin against BOTH failure modes (answering what we
    # shouldn't, and refusing what we should answer).
    #
    # This is tuned on a small synthetic corpus. Re-run the sweep once real documents
    # are loaded -- a corpus with genuinely adjacent-but-absent topics (an HR handbook
    # asked about parental leave) will push the unanswerable scores up and narrow this
    # window.
    retrieval_dense_floor: float = 0.35
    retrieval_lexical_floor: float = 0.05

    # Reranking: a second, sharper pass over the shortlist.
    #
    # Hybrid + RRF is good at RECALL (getting the right passage into the top ~15) but
    # blunt at PRECISION (ordering those 15 well) -- RRF only sees rank, not how well a
    # passage answers THIS question. A reranker reads the query and each passage
    # together and scores their actual relevance, then we keep the best few.
    #
    # It runs ONLY when we are going to answer -- never on a refusal -- so the "no model
    # is called when we abstain" guarantee is untouched (see search.py).
    rerank_enabled: bool = True
    rerank_model: str = "gpt-4o-mini"  # cheap + fast; quality barely differs here
    rerank_input: int = 15  # shortlist size handed to the reranker
    rerank_passage_chars: int = 700  # truncate each passage for the rerank prompt only

    # Conversational query rewriting. A follow-up like "and the price?" carries no
    # subject, so it retrieves nothing on its own. Before searching, we rewrite it into
    # a standalone query using the recent turns -- but only the SEARCH sees the rewrite;
    # generation still gets the user's real words. Skipped on the first message.
    query_rewrite_enabled: bool = True
    query_rewrite_model: str = "gpt-4o-mini"

    # Faithfulness check. After the answer is written, a second pass checks that every
    # claim is actually supported by the retrieved passages, and flags any that aren't.
    # This gates GENERATION the way the abstention floor gates RETRIEVAL -- honesty at
    # both ends. Most valuable on providers without native citations (OpenAI).
    faithfulness_enabled: bool = True
    faithfulness_model: str = "gpt-4o-mini"

    # Multi-hop retrieval. A planner decomposes a multi-part question into a few
    # independent sub-queries, each retrieved in parallel and merged. When on, it also
    # does the follow-up rewriting (one planning call resolves references AND splits).
    # Refusal is still decided on the COMBINED evidence, so the honesty guarantee holds.
    multihop_enabled: bool = True
    multihop_max_subqueries: int = 3  # bound on the plan; most questions use 1
    multihop_per_hop: int = 5  # passages each hop contributes before merging
    multihop_max_context: int = 10  # cap on the merged passage set handed to the model

    cors_origins: list[str] = ["http://localhost:5173"]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
