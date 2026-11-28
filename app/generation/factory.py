from app.generation import anthropic_gen, openai_gen
from app.generation.base import Generator
from app.provider_credentials import llm_provider


def get_generator(provider: str | None = None) -> Generator:
    """Resolve the current tenant's configured LLM provider."""
    name = (provider or llm_provider()).lower()

    if name == "openai":
        return openai_gen.OpenAIGenerator()
    if name == "anthropic":
        return anthropic_gen.AnthropicGenerator()

    raise ValueError(f"Unknown LLM_PROVIDER {name!r}. Expected 'openai' or 'anthropic'.")


def citation_instructions(provider: str | None = None) -> str:
    """Anthropic needs none -- the API emits citations itself."""
    name = (provider or llm_provider()).lower()
    if name == "openai":
        return openai_gen.CITATION_INSTRUCTIONS
    return anthropic_gen.CITATION_INSTRUCTIONS
