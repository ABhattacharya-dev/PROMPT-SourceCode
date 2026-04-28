"""
config.py — Load and validate all configuration from environment variables.

Rules (from RULES.md):
- Never hardcode values that differ between environments.
- Raise clear errors on missing required secrets so the container
  fails fast at startup rather than silently misbehaving at runtime.
- Never expose secrets in __repr__ or logs.
"""

import os
from dataclasses import dataclass, field
from dotenv import load_dotenv

# Load .env file in local / non-containerised runs.
# In Docker the env vars are injected via env_file in compose — load_dotenv
# is a safe no-op when the vars are already present in the environment.
load_dotenv()

# ── Supported models ──────────────────────────────────────────────────────────
# Add new model IDs here to make them available for switching via the API.
AVAILABLE_MODELS: list[str] = [
    "gemini-2.5-flash",
    "gemini-2.0-flash",
    "gemini-3-flash-preview",
    "gemini-3.1-flash-lite-preview",
]

DEFAULT_MODEL = "gemini-3-flash-preview"


@dataclass(frozen=True)
class Config:
    """Immutable, typed config object built from environment variables."""

    # Flask
    flask_env: str
    host: str
    port: int

    # LLM
    llm_provider: str
    llm_model: str
    gemini_api_key: str  # SECRET — never log or expose

    # Security
    backend_token: str   # SECRET — never log or expose
    admin_token: str     # SECRET — for admin-only endpoints (model switching). Falls back to backend_token if not set.
    cors_allowlist: list[str]
    max_input_chars: int
    request_timeout_sec: int
    rate_limit_per_minute: str

    # Infra
    redis_url: str

    # ── Prevent accidental secret leakage in logs/reprs ───────────────────
    def __repr__(self) -> str:
        return (
            f"Config(flask_env={self.flask_env!r}, "
            f"llm_provider={self.llm_provider!r}, "
            f"llm_model={self.llm_model!r}, "
            f"cors_allowlist={self.cors_allowlist!r}, "
            f"max_input_chars={self.max_input_chars}, "
            f"gemini_api_key=<hidden>, "
            f"backend_token=<hidden>, "
            f"admin_token=<hidden>)"
        )

    # ── Factory ───────────────────────────────────────────────────────────
    @classmethod
    def from_env(cls) -> "Config":
        """Build Config from environment. Raises ValueError on missing required vars."""

        # Required secrets — fail fast at startup if missing
        gemini_api_key = os.environ.get("GEMINI_API_KEY", "").strip()
        if not gemini_api_key:
            raise ValueError(
                "Required env var GEMINI_API_KEY is missing or empty. "
                "Copy backend/.env.example to backend/.env and fill it in."
            )

        backend_token = os.environ.get("PROMPT_BACKEND_TOKEN", "").strip()
        if not backend_token:
            raise ValueError(
                "Required env var PROMPT_BACKEND_TOKEN is missing or empty."
            )

        # Optional separate admin token for privileged endpoints (model switching)
        # Falls back to backend_token if PROMPT_ADMIN_TOKEN is not set.
        admin_token = os.environ.get("PROMPT_ADMIN_TOKEN", "").strip() or backend_token

        # CORS allowlist — at least one origin required
        cors_raw = os.environ.get("CORS_ALLOWLIST", "").strip()
        cors_allowlist = [o.strip() for o in cors_raw.split(",") if o.strip()]
        if not cors_allowlist:
            raise ValueError(
                "Required env var CORS_ALLOWLIST is missing or empty. "
                "Provide at least one chrome-extension:// origin."
            )

        # Validate model selection
        llm_model = os.environ.get("LLM_MODEL", DEFAULT_MODEL).strip()
        if llm_model not in AVAILABLE_MODELS:
            raise ValueError(
                f"LLM_MODEL={llm_model!r} is not a supported model. "
                f"Choose one of: {AVAILABLE_MODELS}"
            )

        return cls(
            flask_env=os.environ.get("FLASK_ENV", "production"),
            host=os.environ.get("HOST", "0.0.0.0"),
            port=int(os.environ.get("PORT", "8000")),
            llm_provider=os.environ.get("LLM_PROVIDER", "gemini").lower(),
            llm_model=llm_model,
            gemini_api_key=gemini_api_key,
            backend_token=backend_token,
            admin_token=admin_token,
            cors_allowlist=cors_allowlist,
            max_input_chars=int(os.environ.get("MAX_INPUT_CHARS", "6000")),
            request_timeout_sec=int(os.environ.get("REQUEST_TIMEOUT_SEC", "20")),
            rate_limit_per_minute=os.environ.get("RATE_LIMIT_PER_MINUTE", "5/minute"),
            redis_url=os.environ.get("REDIS_URL", "").strip(),
        )

    @property
    def is_development(self) -> bool:
        return self.flask_env == "development"
