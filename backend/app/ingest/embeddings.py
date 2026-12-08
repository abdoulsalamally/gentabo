import asyncio
import logging
from functools import lru_cache

from openai import AsyncOpenAI, RateLimitError

from app.config import settings
from app.provider_credentials import openai_api_key

logger = logging.getLogger(__name__)

BATCH_SIZE = 96
MAX_RETRIES = 5

@lru_cache(maxsize=32)
def _client_for_key(api_key: str) -> AsyncOpenAI:
    return AsyncOpenAI(api_key=api_key)


def client() -> AsyncOpenAI:
    api_key = openai_api_key()
    if not api_key:
        raise RuntimeError("No OpenAI API key is configured for this tenant.")
    return _client_for_key(api_key)


async def embed_texts(texts: list[str]) -> list[list[float]]:
    """Embed in batches, preserving input order.

    `dimensions` is not cosmetic: text-embedding-3-large returns 3072 dims by
    default, which pgvector cannot HNSW-index (the limit is 2000). The v3 models
    are Matryoshka-trained, so asking for 1536 truncates gracefully rather than
    degrading. This value must match the vector(N) column.
    """
    if not texts:
        return []

    out: list[list[float]] = []
    for start in range(0, len(texts), BATCH_SIZE):
        batch = texts[start : start + BATCH_SIZE]

        for attempt in range(MAX_RETRIES):
            try:
                response = await client().embeddings.create(
                    model=settings.embedding_model,
                    input=batch,
                    dimensions=settings.embedding_dim,
                )
                break
            except RateLimitError:
                if attempt == MAX_RETRIES - 1:
                    raise
                delay = 2**attempt
                logger.warning("Embeddings rate limited; retrying in %ss", delay)
                await asyncio.sleep(delay)

        # The API returns results in order, but each item carries its index, so we
        # sort by it rather than trusting order -- a silent misalignment here would
        # attach every chunk to the wrong vector, and nothing downstream would notice.
        for item in sorted(response.data, key=lambda d: d.index):
            out.append(item.embedding)

    return out


async def embed_query(text: str) -> list[float]:
    embeddings = await embed_texts([text])
    return embeddings[0]
