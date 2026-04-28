"""
app/__init__.py — Flask application factory.

create_app() is the single entry point used by:
  - Gunicorn in Docker:  gunicorn "app:create_app()"
  - pytest fixtures:     create_app(test_config)

Blueprints are registered here as they are implemented.
Middleware (CORS, auth token check) is wired here as a before_request hook.
"""

import logging
import time
from flask import Flask, g, request, jsonify
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

from .config import Config


def create_app(config: Config | None = None) -> Flask:
    """
    Flask application factory.

    Args:
        config: Pre-built Config object. If None, Config.from_env() is called.
                Pass a test config in pytest fixtures to override env vars.

    Returns:
        Configured Flask application.
    """
    app = Flask(__name__)

    # ── 1. Load config ─────────────────────────────────────────────────────
    if config is None:
        config = Config.from_env()

    # Store on app so blueprints can reach it via current_app.config
    app.config["PROMPT_CONFIG"] = config
    app.config["DEBUG"] = config.is_development
    app.config["TESTING"] = False

    # ── 2. Logging ─────────────────────────────────────────────────────────
    log_level = logging.DEBUG if config.is_development else logging.INFO
    logging.basicConfig(
        level=log_level,
        format="%(asctime)s [%(levelname)s] %(name)s — %(message)s",
    )
    logger = logging.getLogger(__name__)
    logger.info("Starting PROMPT backend | env=%s model=%s", config.flask_env, config.llm_model)

    # ── 3. Rate limiter ────────────────────────────────────────────────────
    storage_uri = config.redis_url if config.redis_url else "memory://"
    limiter = Limiter(
        key_func=get_remote_address,
        app=app,
        default_limits=[config.rate_limit_per_minute],
        storage_uri=storage_uri,
        headers_enabled=True,  # expose X-RateLimit-* headers to client
    )
    app.extensions["limiter"] = limiter

    # ── 4. Request lifecycle hooks ─────────────────────────────────────────

    @app.before_request
    def _start_timer() -> None:
        """Record request start time for latency logging."""
        g.start_time = time.monotonic()

    @app.before_request
    def _enforce_cors_origin() -> None:
        """
        Reject requests whose Origin is not in the CORS allowlist.

        Extension-to-backend calls always include an Origin header.
        Requests with no Origin (e.g. direct curl hits in dev) are allowed
        through in development mode only — blocked in production.
        """
        cfg: Config = app.config["PROMPT_CONFIG"]
        origin = request.headers.get("Origin", "")

        if not origin:
            if cfg.is_development:
                return  # allow origin-less requests in dev for easy testing
            # In production, require an origin on all API calls
            if request.path.startswith("/api/"):
                return _error("Missing Origin header.", 403)
            return

        if origin not in cfg.cors_allowlist:
            logger.warning("Blocked request from unlisted origin: %s", origin)
            return _error("Origin not allowed.", 403)

    @app.after_request
    def _add_cors_headers(response):
        """
        Add CORS headers only for allowed origins.
        Nginx handles broad security headers; Flask handles CORS here
        because we need per-request origin matching.
        """
        cfg: Config = app.config["PROMPT_CONFIG"]
        origin = request.headers.get("Origin", "")

        if origin in cfg.cors_allowlist:
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Access-Control-Allow-Methods"] = "POST, GET, OPTIONS"
            response.headers["Access-Control-Allow-Headers"] = (
                "Content-Type, X-Prompt-Token, X-Prompt-Admin-Token"
            )
            response.headers["Access-Control-Max-Age"] = "600"
            response.headers["Vary"] = "Origin"

        return response

    @app.after_request
    def _log_request(response):
        """Log every request with method, path, status, and latency."""
        duration_ms = (time.monotonic() - g.get("start_time", time.monotonic())) * 1000
        logger.info(
            "%s %s → %s  (%.1f ms)",
            request.method,
            request.path,
            response.status_code,
            duration_ms,
        )
        return response

    # ── 5. Register blueprints ─────────────────────────────────────────────
    # Health routes (no auth required)
    from .routes.health import health_bp
    app.register_blueprint(health_bp, url_prefix="/api/v1")

    # Refine route (requires auth token)
    from .routes.refine import refine_bp
    app.register_blueprint(refine_bp, url_prefix="/api/v1")

    # Model switching route (requires auth token)
    from .routes.model import model_bp
    app.register_blueprint(model_bp, url_prefix="/api/v1")

    # ── 6. Pre-create shared provider instance ─────────────────────────────
    # Stored in app.config so switch_model() in model_bp affects refine calls.
    from .providers.base import get_provider
    app.config["PROMPT_PROVIDER"] = get_provider(config)
    logger.info("Provider ready | model=%s", app.config["PROMPT_PROVIDER"].model_name)

    # ── 7. Generic error handlers ─────────────────────────────────────────────
    @app.errorhandler(404)
    def _not_found(e):
        return jsonify({"error": "Not found.", "code": "NOT_FOUND"}), 404

    @app.errorhandler(405)
    def _method_not_allowed(e):
        return jsonify({"error": "Method not allowed.", "code": "METHOD_NOT_ALLOWED"}), 405

    @app.errorhandler(429)
    def _rate_limited(e):
        return jsonify({"error": "Too many requests.", "code": "RATE_LIMITED"}), 429

    @app.errorhandler(500)
    def _server_error(e):
        logger.error("Unhandled server error: %s", e, exc_info=True)
        return jsonify({"error": "Internal server error.", "code": "SERVER_ERROR"}), 500

    return app


# ── Helpers ────────────────────────────────────────────────────────────────

def _error(message: str, status: int):
    """Return a JSON error response — used inside before_request hooks."""
    from flask import make_response
    return make_response(jsonify({"error": message, "code": f"HTTP_{status}"}), status)
