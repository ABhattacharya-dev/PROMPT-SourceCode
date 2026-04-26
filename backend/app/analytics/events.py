"""
analytics/events.py — Usage event capture.

Phase 1: Log-based only (structured log line per event).
Phase 3: Will persist events to PostgreSQL for the admin dashboard.

Keeping this as a separate module means the route code never needs
to change when we upgrade the storage backend.
"""

import logging

logger = logging.getLogger(__name__)


def log_refine_event(*, status: str, model: str) -> None:
    """
    Record a refine request event.

    Args:
        status: "success" | "error" | "timeout"
        model:  LLM model name used for the request.

    Phase 1: writes a structured log line.
    Phase 3: will also insert a row into PostgreSQL analytics table.
    """
    logger.info(
        "ANALYTICS event=refine status=%s model=%s",
        status,
        model,
    )
