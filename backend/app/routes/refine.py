"""
routes/refine.py — POST /api/v1/refine

The main endpoint. Flow:
  1. require_token verifies X-Prompt-Token header
  2. Parse and validate JSON body (prompt + instruction)
  3. Enforce MAX_INPUT_CHARS cap on both fields
  4. Call LLM provider via abstraction layer
  5. Return refined text in JSON response
  6. On error: return structured JSON error, never stack traces

Request:
    POST /api/v1/refine
    Headers:
        Content-Type: application/json
        X-Prompt-Token: <PROMPT_BACKEND_TOKEN>
    Body:
        {
            "prompt":      "The original text to refine",
            "instruction": "Make it more concise and professional"
        }

Response 200:
    {
        "refined": "The refined text output",
        "model":   "gemini-2.0-flash"
    }

Errors:
    400 — missing/invalid fields or input too large
    401 — bad or missing X-Prompt-Token
    429 — rate limit exceeded
    502 — LLM provider error
    504 — LLM provider timeout
"""

import logging
from flask import Blueprint, current_app, request, jsonify

from app.middleware.auth import require_token
from app.providers.base import get_provider, LLMProviderError, LLMTimeoutError
from app.analytics.events import log_refine_event

logger = logging.getLogger(__name__)

refine_bp = Blueprint("refine", __name__)


@refine_bp.post("/refine")
@require_token
def refine():
    """Refine a prompt using the configured LLM provider."""
    cfg = current_app.config["PROMPT_CONFIG"]

    # ── 1. Parse request body ──────────────────────────────────────────────
    data = request.get_json(silent=True)
    if not data:
        return _error("Request body must be valid JSON.", "INVALID_JSON", 400)

    prompt: str = data.get("prompt", "")
    instruction: str = data.get("instruction", "")
    modifiers: list = data.get("modifiers", [])

    # ── 2. Validate required fields ───────────────────────────────────────
    if not prompt or not prompt.strip():
        return _error("'prompt' field is required and must not be empty.", "MISSING_PROMPT", 400)

    if (not instruction or not instruction.strip()) and not modifiers:
        return _error("'instruction' or at least one preset option is required.", "MISSING_INSTRUCTION", 400)

    # ── 3. Enforce size cap ──────────────────────────────────────────────
    max_chars = cfg.max_input_chars
    if len(prompt) > max_chars:
        return _error(
            f"'prompt' exceeds max length of {max_chars} characters.",
            "PROMPT_TOO_LONG",
            400,
        )
    if len(instruction) > 500:
        return _error("'instruction' exceeds max length of 500 characters.", "INSTRUCTION_TOO_LONG", 400)

    # ── 4. Call LLM provider ────────────────────────────────────────────
    # Use shared provider instance so model switches (via /api/v1/model) take effect
    provider = current_app.config.get("PROMPT_PROVIDER") or get_provider(cfg)
    try:
        refined = provider.refine(
            prompt=prompt.strip(),
            instruction=instruction.strip() if instruction else "",
            modifiers=modifiers,
            timeout_sec=cfg.request_timeout_sec,
        )
    except LLMTimeoutError as exc:
        logger.warning("Refine timeout | model=%s | %s", provider.model_name, exc)
        log_refine_event(status="timeout", model=provider.model_name)
        return _error("LLM provider timed out. Please try again.", "PROVIDER_TIMEOUT", 504)

    except LLMProviderError as exc:
        logger.error("Refine provider error | model=%s | %s", provider.model_name, exc)
        log_refine_event(status="error", model=provider.model_name)
        return _error(str(exc), "PROVIDER_ERROR", 502)

    except Exception as exc:
        logger.error("Refine unexpected error | %s", exc, exc_info=True)
        log_refine_event(status="error", model=provider.model_name)
        return _error("An unexpected error occurred.", "SERVER_ERROR", 500)

    # ── 5. Log success and return ────────────────────────────────────────
    log_refine_event(status="success", model=provider.model_name)
    logger.info(
        "Refine success | model=%s | prompt_len=%d | refined_len=%d",
        provider.model_name,
        len(prompt),
        len(refined),
    )

    return jsonify({"refined": refined, "model": provider.model_name}), 200


# ── Helper ─────────────────────────────────────────────────────────────────

def _error(message: str, code: str, status: int):
    return jsonify({"error": message, "code": code}), status
