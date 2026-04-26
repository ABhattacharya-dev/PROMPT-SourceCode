"""
tests/test_health.py — Health endpoint smoke tests.

Covers:
  - GET /api/v1/health/live  → always 200
  - GET /api/v1/health/ready → 200 when Redis is not configured (no Redis needed)
"""


def test_liveness_returns_200(client):
    response = client.get("/api/v1/health/live")
    assert response.status_code == 200


def test_liveness_body(client):
    response = client.get("/api/v1/health/live")
    data = response.get_json()
    assert data == {"status": "ok"}


def test_readiness_returns_200_without_redis(client):
    """When REDIS_URL is empty, ready returns 200 with 'not_configured' check."""
    response = client.get("/api/v1/health/ready")
    assert response.status_code == 200


def test_readiness_body_without_redis(client):
    response = client.get("/api/v1/health/ready")
    data = response.get_json()
    assert data["status"] == "ok"
    assert data["checks"]["redis"] == "not_configured"


def test_unknown_route_returns_404(client):
    response = client.get("/api/v1/nonexistent")
    assert response.status_code == 404
    data = response.get_json()
    assert data["code"] == "NOT_FOUND"
