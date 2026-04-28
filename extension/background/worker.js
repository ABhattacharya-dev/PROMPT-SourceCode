/**
 * background/worker.js — Manifest V3 Service Worker.
 *
 * ╔══════════════════════════════════════════════════════════════════╗
 * ║  SECURITY BOUNDARY: This is the ONLY place that:               ║
 * ║    • reads PROMPT_BACKEND_TOKEN from config.js                  ║
 * ║    • makes HTTP requests to the backend                         ║
 * ║  Content scripts NEVER see the token. They send a message here  ║
 * ║  and receive back a result or a structured error.               ║
 * ╚══════════════════════════════════════════════════════════════════╝
 *
 * Message protocol (content script ↔ worker):
 *
 *   Request:   { type: "REFINE_REQUEST", prompt: string, instruction: string }
 *   Response:  { ok: true,  refined: string, model: string }
 *            | { ok: false, error: string,   code: string  }
 *
 * Error codes:
 *   EMPTY_PROMPT       — prompt field is empty
 *   EMPTY_INSTRUCTION  — instruction field is empty
 *   NOT_CONFIGURED     — backend URL or token not set in options
 *   NETWORK_ERROR      — fetch() threw (offline, DNS failure, etc.)
 *   UNAUTHORIZED       — backend rejected the token
 *   RATE_LIMITED       — backend rate limit hit
 *   PROVIDER_ERROR     — LLM provider returned an error
 *   PROVIDER_TIMEOUT   — LLM provider timed out
 *   BACKEND_ERROR      — generic backend error
 *   WORKER_ERROR       — unexpected worker-side error
 */

"use strict";

// Load hardcoded config fallbacks
importScripts('../config.js');

// ── Config ────────────────────────────────────────────────────────────────────
const MAX_RETRIES       = 2;
const BASE_RETRY_MS     = 500;    // 500ms → 1000ms backoff
const RETRYABLE_STATUSES = new Set([429, 500, 504]);

// ── Settings cache ────────────────────────────────────────────────────────────
// Avoids a storage read on every request.
// Invalidated when the options page sends SETTINGS_UPDATED.
let _settingsCache = null;

// ── Message router ────────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  switch (message.type) {

    case "REFINE_REQUEST":
      // Return true immediately to keep the channel open for async reply
      handleRefine(message).then(sendResponse).catch((err) => {
        sendResponse({ ok: false, error: err.message, code: "WORKER_ERROR" });
      });
      return true;

    case "SETTINGS_UPDATED":
      // Clear the cache so the next REFINE_REQUEST picks up new URL/token values
      _settingsCache = null;
      sendResponse({ ok: true });
      break;

    default:
      sendResponse({ ok: false, error: "Unknown message type.", code: "UNKNOWN" });
  }
});

// ── Handle REFINE_REQUEST ─────────────────────────────────────────────────────
async function handleRefine({ prompt, instruction, modifiers = [] }) {

  // Basic validation before touching storage or network
  if (!prompt?.trim()) {
    return err("Prompt cannot be empty.", "EMPTY_PROMPT");
  }
  // If we have modifiers, instruction can be empty, but otherwise it must exist
  if (!instruction?.trim() && (!modifiers || modifiers.length === 0)) {
    return err("Instruction cannot be empty.", "EMPTY_INSTRUCTION");
  }

  // Load settings (cached)
  const settings = await loadSettings();

  if (!settings.url) {
    return err(
      "Backend URL is not configured. Click the PROMPT icon and open Settings.",
      "NOT_CONFIGURED"
    );
  }
  if (!settings.token) {
    return err(
      "Backend token is not configured. Click the PROMPT icon and open Settings.",
      "NOT_CONFIGURED"
    );
  }

  // Call backend with retry
  return await callWithRetry(settings, prompt.trim(), (instruction || "").trim(), modifiers);
}

// ── Retry loop ────────────────────────────────────────────────────────────────
async function callWithRetry(settings, prompt, instruction, modifiers) {
  let lastErr = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      await sleep(BASE_RETRY_MS * Math.pow(2, attempt - 1)); // 500ms, 1000ms
    }

    try {
      return await callBackend(settings, prompt, instruction, modifiers);
    } catch (e) {
      lastErr = e;
      if (!e.retryable) break; // don't retry auth failures, validation errors etc.
    }
  }

  return {
    ok:    false,
    error: lastErr?.message || "Request failed after retries.",
    code:  lastErr?.code    || "NETWORK_ERROR",
  };
}

// ── Single backend call ───────────────────────────────────────────────────────
async function callBackend(settings, prompt, instruction, modifiers) {

  // Build Origin from extension ID — must match CORS_ALLOWLIST in backend
  const origin = `chrome-extension://${chrome.runtime.id}`;

  let response;
  try {
    response = await fetch(settings.url, {
      method:  "POST",
      headers: {
        "Content-Type":  "application/json",
        "X-Prompt-Token": settings.token,  // ← token stays here, never goes to content
        "Origin":         origin,
      },
      body: JSON.stringify({ prompt, instruction, modifiers }),
    });
  } catch (fetchErr) {
    // fetch() itself threw — network unreachable, DNS failure, etc.
    const e = new Error(`Network error: ${fetchErr.message}`);
    e.code      = "NETWORK_ERROR";
    e.retryable = true;
    throw e;
  }

  // Parse response body
  let data = {};
  try { data = await response.json(); } catch { /* ignore parse failure */ }

  // ── Success ───────────────────────────────────────────────────────────
  if (response.ok) {
    return { ok: true, refined: data.refined ?? "", model: data.model ?? "" };
  }

  // ── Map HTTP status to error ──────────────────────────────────────────
  const code = data.code || httpCodeToErrorCode(response.status);
  const msg  = data.error || `Backend error (HTTP ${response.status})`;

  const e = new Error(msg);
  e.code      = code;
  e.retryable = RETRYABLE_STATUSES.has(response.status);
  throw e;
}

// ── Settings loader ───────────────────────────────────────────────────────────
async function loadSettings() {
  if (_settingsCache) return _settingsCache;

  // We are bypassing chrome.storage to prevent configuration drift and hide tokens.
  _settingsCache = {
    url:   PROMPT_CONFIG.DEFAULT_BACKEND_URL,
    token: PROMPT_CONFIG.DEFAULT_BACKEND_TOKEN,
  };

  return _settingsCache;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function err(message, code) {
  return { ok: false, error: message, code };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function httpCodeToErrorCode(status) {
  const map = {
    401: "UNAUTHORIZED",
    429: "RATE_LIMITED",
    400: "BAD_REQUEST",
    502: "PROVIDER_ERROR",
    504: "PROVIDER_TIMEOUT",
  };
  return map[status] || "BACKEND_ERROR";
}
