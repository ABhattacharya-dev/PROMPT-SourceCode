"""
middleware/auth.py — Shared token authentication decorator.

Every protected route must be decorated with @require_token.
The extension sends X-Prompt-Token in every request.
The backend compares it against PROMPT_BACKEND_TOKEN using a
constant-time comparison to prevent timing-based attacks.
"""

import hmac
import logging
import functools
from flask import request, jsonify, current_app

logger = logging.getLogger(__name__)


def require_token(f):
    """
    Decorator: reject requests whose X-Prompt-Token doesn't match
    the configured PROMPT_BACKEND_TOKEN.

    Usage:
        @refine_bp.post("/refine")
        @require_token
        def refine():
            ...
    """
    @functools.wraps(f)
    def decorated(*args, **kwargs):
        provided = request.headers.get("X-Prompt-Token", "")
        expected = current_app.config["PROMPT_CONFIG"].backend_token

        # hmac.compare_digest: constant-time comparison — prevents timing attacks
        if not provided or not hmac.compare_digest(
            provided.encode("utf-8"),
            expected.encode("utf-8"),
        ):
            # Log the failure (but NEVER log the token value itself)
            logger.warning(
                "Auth failure | ip=%s path=%s token_present=%s",
                request.remote_addr,
                request.path,
                bool(provided),
            )
            return jsonify({"error": "Unauthorized.", "code": "UNAUTHORIZED"}), 401

        return f(*args, **kwargs)

    return decorated
