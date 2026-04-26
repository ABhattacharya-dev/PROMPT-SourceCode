"""
tests/conftest.py — Shared pytest fixtures.

Provides a test app instance with:
- Hardcoded test config (no real env vars needed)
- Rate limiting disabled (so tests don't throttle each other)
- In-memory limiter storage (no Redis needed)
"""

import pytest
from app import create_app
from app.config import Config


@pytest.fixture(scope="session")
def test_config() -> Config:
    """Immutable config used across the entire test session."""
    return Config(
        flask_env="development",       # allows origin-less requests in CORS check
        host="0.0.0.0",
        port=8000,
        llm_provider="gemini",
        llm_model="gemini-2.0-flash",
        gemini_api_key="test-api-key-not-real",
        backend_token="test-backend-token",
        cors_allowlist=["chrome-extension://test_extension_id"],
        max_input_chars=6000,
        request_timeout_sec=5,
        rate_limit_per_minute="1000/minute",  # effectively unlimited during tests
        redis_url="",                          # memory:// fallback
    )


@pytest.fixture(scope="session")
def app(test_config):
    """Flask app instance for the test session."""
    flask_app = create_app(test_config)
    flask_app.config["TESTING"] = True
    flask_app.config["RATELIMIT_ENABLED"] = False  # disable rate limiting in tests
    return flask_app


@pytest.fixture()
def client(app):
    """Test client — fresh per test function."""
    return app.test_client()


# ── Shared request helpers ─────────────────────────────────────────────────

VALID_TOKEN_HEADER = {"X-Prompt-Token": "test-backend-token"}
WRONG_TOKEN_HEADER = {"X-Prompt-Token": "wrong-token"}
