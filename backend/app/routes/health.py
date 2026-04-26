"""
routes/health.py — Liveness and readiness probes.

GET /api/v1/health/live   — is the process alive? (no deps checked)
GET /api/v1/health/ready  — is the app ready to serve traffic?
                            checks Redis connectivity if configured.

No auth required on health endpoints — orchestrators call these directly.
"""

import logging
from flask import Blueprint, current_app, jsonify

logger = logging.getLogger(__name__)

health_bp = Blueprint("health", __name__)


@health_bp.get("/health/live")
def liveness():
    """
    Liveness probe: returns 200 as long as the process is running.
    If this fails, the orchestrator restarts the container.
    """
    return jsonify({"status": "ok"}), 200


@health_bp.get("/health/ready")
def readiness():
    """
    Readiness probe: checks that all dependencies are reachable.
    Returns 200 if ready, 503 if not — orchestrator stops routing traffic.
    """
    checks: dict[str, str] = {}
    healthy = True

    # ── Redis check ────────────────────────────────────────────────────────
    cfg = current_app.config["PROMPT_CONFIG"]
    if cfg.redis_url:
        try:
            import redis as redis_client
            r = redis_client.from_url(cfg.redis_url, socket_connect_timeout=2)
            r.ping()
            checks["redis"] = "ok"
        except Exception as exc:
            logger.warning("Readiness: Redis ping failed — %s", exc)
            checks["redis"] = "unavailable"
            healthy = False
    else:
        checks["redis"] = "not_configured"

    status_code = 200 if healthy else 503
    return jsonify({"status": "ok" if healthy else "degraded", "checks": checks}), status_code
