from app.config import settings
from app.generation import anthropic_gen, openai_gen
from app.generation.base import Generator


def get_generator(provider: str | None = None) -> Generator:
    """Resolve the configured LLM provider. Switching is an env var, not a rewrite."""
    name = (provider or settings.llm_provider).lower()

    if name == "openai":
        return openai_gen.OpenAIGenerator()
    if name == "anthropic":
        return anthropic_gen.AnthropicGenerator()

    raise ValueError(f"Unknown LLM_PROVIDER {name!r}. Expected 'openai' or 'anthropic'.")


def citation_instructions(provider: str | None = None) -> str:
    """Anthropic needs none -- the API emits citations itself."""
    name = (provider or settings.llm_provider).lower()
    if name == "openai":
        return openai_gen.CITATION_INSTRUCTIONS
    return anthropic_gen.CITATION_INSTRUCTIONS
