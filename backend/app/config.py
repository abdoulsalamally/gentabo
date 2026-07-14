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

    # Which LLM answers. Swapping this is an env var, not a code change.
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
    ocr_concurrency: int = 5  # pages are independent; serial OCR of a long scan hangs

    # Uploaded originals. In production this MUST point at a mounted volume, or the
    # files vanish on every redeploy and re-ingestion silently breaks.
    storage_dir: str = "./storage"

    # The built frontend. Present in the production image, absent in development
    # (where Vite serves it), so the SPA mount is skipped locally.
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

    cors_origins: list[str] = ["http://localhost:5173"]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
