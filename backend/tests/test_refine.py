"""
tests/test_refine.py — Refine endpoint tests.

Gemini SDK is fully mocked — no real API calls are made.
Tests cover: auth, input validation, success path, provider errors.
"""

from unittest.mock import patch, MagicMock
import pytest


# ── Fixtures ───────────────────────────────────────────────────────────────

@pytest.fixture()
def mock_gemini():
    """
    Patch the Gemini SDK so no real API call is made.
    Returns the mock model instance so individual tests can configure
    what generate_content returns.
    """
    mock_model_instance = MagicMock()

    with patch("google.generativeai.configure"), \
         patch("google.generativeai.GenerativeModel", return_value=mock_model_instance), \
         patch("google.generativeai.GenerationConfig", return_value=MagicMock()):
        yield mock_model_instance


def _make_response(text: str) -> MagicMock:
    """Build a mock Gemini response object with a .text attribute."""
    mock_resp = MagicMock()
    mock_resp.text = text
    return mock_resp


# ── Auth tests ─────────────────────────────────────────────────────────────

def test_refine_no_token_returns_401(client, mock_gemini):
    response = client.post(
        "/api/v1/refine",
        json={"prompt": "hello", "instruction": "make formal"},
    )
    assert response.status_code == 401
    assert response.get_json()["code"] == "UNAUTHORIZED"


def test_refine_wrong_token_returns_401(client, mock_gemini):
    response = client.post(
        "/api/v1/refine",
        json={"prompt": "hello", "instruction": "make formal"},
        headers={"X-Prompt-Token": "totally-wrong-token"},
    )
    assert response.status_code == 401
    assert response.get_json()["code"] == "UNAUTHORIZED"


# ── Input validation tests ─────────────────────────────────────────────────

def test_refine_missing_body_returns_400(client, mock_gemini):
    response = client.post(
        "/api/v1/refine",
        data="not json",
        content_type="text/plain",
        headers={"X-Prompt-Token": "test-backend-token"},
    )
    assert response.status_code == 400
    assert response.get_json()["code"] == "INVALID_JSON"


def test_refine_empty_prompt_returns_400(client, mock_gemini):
    response = client.post(
        "/api/v1/refine",
        json={"prompt": "   ", "instruction": "make formal"},
        headers={"X-Prompt-Token": "test-backend-token"},
    )
    assert response.status_code == 400
    assert response.get_json()["code"] == "MISSING_PROMPT"


def test_refine_missing_instruction_returns_400(client, mock_gemini):
    response = client.post(
        "/api/v1/refine",
        json={"prompt": "hello world"},
        headers={"X-Prompt-Token": "test-backend-token"},
    )
    assert response.status_code == 400
    assert response.get_json()["code"] == "MISSING_INSTRUCTION"


def test_refine_oversized_prompt_returns_400(client, mock_gemini):
    big_prompt = "x" * 7000  # exceeds MAX_INPUT_CHARS=6000
    response = client.post(
        "/api/v1/refine",
        json={"prompt": big_prompt, "instruction": "make formal"},
        headers={"X-Prompt-Token": "test-backend-token"},
    )
    assert response.status_code == 400
    assert response.get_json()["code"] == "PROMPT_TOO_LONG"


def test_refine_oversized_instruction_returns_400(client, mock_gemini):
    big_instruction = "x" * 501  # exceeds 500 char cap
    response = client.post(
        "/api/v1/refine",
        json={"prompt": "hello", "instruction": big_instruction},
        headers={"X-Prompt-Token": "test-backend-token"},
    )
    assert response.status_code == 400
    assert response.get_json()["code"] == "INSTRUCTION_TOO_LONG"


# ── Success path ───────────────────────────────────────────────────────────

def test_refine_success(client, mock_gemini):
    mock_gemini.generate_content.return_value = _make_response("Good day to you, sir.")

    response = client.post(
        "/api/v1/refine",
        json={"prompt": "hey whats up", "instruction": "make it formal"},
        headers={"X-Prompt-Token": "test-backend-token"},
    )

    assert response.status_code == 200
    data = response.get_json()
    assert data["refined"] == "Good day to you, sir."
    assert data["model"] == "gemini-2.0-flash"


def test_refine_response_strips_whitespace(client, mock_gemini):
    """Gemini responses with surrounding whitespace should be stripped."""
    mock_gemini.generate_content.return_value = _make_response("  Refined text.  \n")

    response = client.post(
        "/api/v1/refine",
        json={"prompt": "hello", "instruction": "fix grammar"},
        headers={"X-Prompt-Token": "test-backend-token"},
    )

    assert response.status_code == 200
    assert response.get_json()["refined"] == "Refined text."


# ── Provider error paths ───────────────────────────────────────────────────

def test_refine_provider_error_returns_502(client, mock_gemini):
    from app.providers.base import LLMProviderError
    mock_gemini.generate_content.side_effect = LLMProviderError("Gemini blocked the request.")

    response = client.post(
        "/api/v1/refine",
        json={"prompt": "hello", "instruction": "make formal"},
        headers={"X-Prompt-Token": "test-backend-token"},
    )

    assert response.status_code == 502
    assert response.get_json()["code"] == "PROVIDER_ERROR"


def test_refine_timeout_returns_504(client, mock_gemini):
    from app.providers.base import LLMTimeoutError
    mock_gemini.generate_content.side_effect = LLMTimeoutError("Timed out.")

    response = client.post(
        "/api/v1/refine",
        json={"prompt": "hello", "instruction": "make formal"},
        headers={"X-Prompt-Token": "test-backend-token"},
    )

    assert response.status_code == 504
    assert response.get_json()["code"] == "PROVIDER_TIMEOUT"
