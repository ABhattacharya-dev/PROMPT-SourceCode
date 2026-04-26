"""
providers/gemini.py — Google Gemini LLM provider implementation.

Implements LLMProvider using the google-generativeai SDK.
The Gemini API key is injected here from config — never hardcoded.

System prompt is designed specifically for prompt refinement:
  - Returns ONLY the refined text (no commentary, no markdown wrapping)
  - Applies the instruction precisely
  - Preserves original meaning unless instructed otherwise
"""

import logging
import concurrent.futures
from typing import Any

import google.generativeai as genai
from google.generativeai.types import HarmCategory, HarmBlockThreshold

from app.providers.base import LLMProvider, LLMProviderError, LLMTimeoutError

logger = logging.getLogger(__name__)

# ── System prompt for refinement ──────────────────────────────────────────────
_SYSTEM_PROMPT = """You are a precise prompt refinement assistant.

Your task:
- Take the user's original text and their refinement instruction.
- Apply the instruction exactly as described.
- Return ONLY the refined text — no explanations, no commentary, no markdown code fences, no preamble like "Here is the refined version:".
- Preserve the original meaning and intent unless the instruction explicitly asks you to change it.
- If the instruction is to improve grammar, fix only grammar. If it's to make something formal, change tone only. Follow the instruction literally.

Output: The refined text and nothing else."""


class GeminiProvider(LLMProvider):
    """Google Gemini implementation of LLMProvider."""

    def __init__(self, api_key: str, model: str) -> None:
        # Configure the SDK with the server-side API key
        genai.configure(api_key=api_key)
        self._model_name = model
        self._model = genai.GenerativeModel(
            model_name=model,
            system_instruction=_SYSTEM_PROMPT,
            generation_config=genai.GenerationConfig(
                temperature=0.4,        # low temp = more predictable refinements
                max_output_tokens=2048,
                candidate_count=1,
            ),
            # Block only clearly harmful content — don't over-block refinement tasks
            safety_settings={
                HarmCategory.HARM_CATEGORY_HARASSMENT: HarmBlockThreshold.BLOCK_ONLY_HIGH,
                HarmCategory.HARM_CATEGORY_HATE_SPEECH: HarmBlockThreshold.BLOCK_ONLY_HIGH,
                HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT: HarmBlockThreshold.BLOCK_ONLY_HIGH,
                HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT: HarmBlockThreshold.BLOCK_ONLY_HIGH,
            },
        )
        logger.info("GeminiProvider initialized | model=%s", model)

    @property
    def model_name(self) -> str:
        return self._model_name

    def refine(self, prompt: str, instruction: str, timeout_sec: int) -> str:
        """
        Refine prompt text using Gemini.

        Uses a thread-based timeout wrapper because the Gemini SDK
        does not expose a reliable per-call timeout API.
        """
        user_message = f"Instruction: {instruction}\n\nOriginal text:\n{prompt}"

        def _call() -> Any:
            return self._model.generate_content(user_message)

        # Run SDK call in a thread — enforce timeout from config
        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as executor:
            future = executor.submit(_call)
            try:
                response = future.result(timeout=timeout_sec)
            except concurrent.futures.TimeoutError:
                future.cancel()
                logger.warning(
                    "Gemini call timed out after %ss | model=%s",
                    timeout_sec,
                    self._model_name,
                )
                raise LLMTimeoutError(
                    f"Gemini did not respond within {timeout_sec} seconds."
                )

        # ── Validate response ──────────────────────────────────────────────
        try:
            text = response.text
        except Exception as exc:
            # response.text raises if the response was blocked or empty
            logger.error(
                "Gemini response invalid | model=%s | reason=%s",
                self._model_name,
                exc,
            )
            raise LLMProviderError(
                "Gemini returned an invalid or blocked response. "
                "Try rephrasing your instruction."
            ) from exc

        if not text or not text.strip():
            raise LLMProviderError("Gemini returned an empty response.")

        return text.strip()
