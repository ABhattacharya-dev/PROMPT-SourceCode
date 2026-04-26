"""
providers/base.py — LLM provider abstraction.

All LLM calls in this project MUST go through this interface.
Adding a new provider (OpenAI, Claude, etc.) = subclass LLMProvider,
implement refine(), register in get_provider().

Rules (from RULES.md):
- Never call any LLM SDK directly from a route.
- Always go through this abstraction layer.
"""

from abc import ABC, abstractmethod
from app.config import Config


class LLMProvider(ABC):
    """Abstract base class for all LLM provider implementations."""

    @abstractmethod
    def refine(self, prompt: str, instruction: str, timeout_sec: int) -> str:
        """
        Refine the given prompt text according to the instruction.

        Args:
            prompt:      The original text to be refined.
            instruction: The user's refinement instruction
                         (e.g. "make it more formal", "fix grammar").
            timeout_sec: Max seconds to wait for the LLM response.

        Returns:
            The refined text as a plain string.

        Raises:
            LLMProviderError: On any provider-side failure.
            LLMTimeoutError:  If the provider exceeds timeout_sec.
        """
        ...

    @property
    @abstractmethod
    def model_name(self) -> str:
        """Human-readable model identifier (e.g. 'gemini-2.0-flash')."""
        ...


# ── Errors ────────────────────────────────────────────────────────────────────

class LLMProviderError(Exception):
    """Raised when the LLM provider returns an error or unexpected response."""
    pass


class LLMTimeoutError(LLMProviderError):
    """Raised when the LLM provider call exceeds the configured timeout."""
    pass


# ── Factory ───────────────────────────────────────────────────────────────────

def get_provider(config: Config) -> LLMProvider:
    """
    Return an LLMProvider instance for the configured provider.

    Add new providers here as they are implemented.
    """
    provider = config.llm_provider.lower()

    if provider == "gemini":
        from app.providers.gemini import GeminiProvider
        return GeminiProvider(
            api_key=config.gemini_api_key,
            model=config.llm_model,
        )

    raise ValueError(
        f"Unknown LLM provider: {provider!r}. "
        f"Supported providers: ['gemini']"
    )
