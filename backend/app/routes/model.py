"""
routes/model.py — GET/POST /api/v1/model

Allows querying and switching the active LLM model at runtime
without restarting the server.

GET  /api/v1/model
    Returns the currently active model and the list of available models.
    Response 200:
        {
            "active_model":      "gemini-2.5-flash",
            "available_models":  ["gemini-2.5-flash", "gemini-3-flash-preview", ...]
        }

POST /api/v1/model
    Switches the active model for all subsequent requests.
    Request body:
        { "model": "gemini-3.1-flash-lite-preview" }
    Response 200:
        { "active_model": "gemini-3.1-flash-lite-preview", "previous_model": "gemini-2.5-flash" }
    Errors:
        400 — missing or unknown model name
        401 — bad or missing X-Prompt-Token
"""

import hmac
import logging
from flask import Blueprint, current_app, request, jsonify

from app.middleware.auth import require_token
from app.config import AVAILABLE_MODELS
from app.providers.base import get_provider

logger = logging.getLogger(__name__)

model_bp = Blueprint("model", __name__)


@model_bp.get("/model")
@require_token
def get_model():
    """Return the currently active model and all available options."""
    provider = _get_or_create_provider()
    return jsonify({
        "active_model":     provider.model_name,
        "available_models": AVAILABLE_MODELS,
    }), 200


@model_bp.post("/model")
@require_token
def set_model():
    """
    Switch the active model for all future requests.
    Requires the PROMPT_ADMIN_TOKEN (or PROMPT_BACKEND_TOKEN if admin token not set).
    """
    cfg = current_app.config["PROMPT_CONFIG"]

    # Extra guard: verify admin token (separate from the regular backend token)
    provided_admin = request.headers.get("X-Prompt-Admin-Token", "")
    if not provided_admin or not hmac.compare_digest(
        provided_admin.encode("utf-8"),
        cfg.admin_token.encode("utf-8"),
    ):
        logger.warning(
            "Admin auth failure on model switch | ip=%s token_present=%s",
            request.remote_addr,
            bool(provided_admin),
        )
        return _error("Admin authorization required.", "UNAUTHORIZED", 401)

    data = request.get_json(silent=True)
    if not data:
        return _error("Request body must be valid JSON.", "INVALID_JSON", 400)

    model: str = (data.get("model") or "").strip()
    if not model:
        return _error("'model' field is required.", "MISSING_MODEL", 400)

    if model not in AVAILABLE_MODELS:
        return _error(
            f"Unknown model {model!r}. Available: {AVAILABLE_MODELS}",
            "UNKNOWN_MODEL",
            400,
        )

    provider = _get_or_create_provider()
    previous = provider.model_name

    if hasattr(provider, "switch_model"):
        provider.switch_model(model)
    else:
        from app.providers.gemini import GeminiProvider
        new_provider = GeminiProvider(api_key=cfg.gemini_api_key, model=model)
        current_app.config["PROMPT_PROVIDER"] = new_provider

    logger.info("Model switched | previous=%s | new=%s | ip=%s", previous, model, request.remote_addr)

    return jsonify({
        "active_model":   model,
        "previous_model": previous,
    }), 200


# ── Internal helpers ──────────────────────────────────────────────────────────

def _get_or_create_provider():
    """
    Return the cached provider from app.config, creating it on first use.
    This ensures a single provider instance is shared across all requests
    so switch_model() actually affects future refine calls.
    """
    if "PROMPT_PROVIDER" not in current_app.config:
        cfg = current_app.config["PROMPT_CONFIG"]
        current_app.config["PROMPT_PROVIDER"] = get_provider(cfg)
    return current_app.config["PROMPT_PROVIDER"]


def _error(message: str, code: str, status: int):
    return jsonify({"error": message, "code": code}), status
