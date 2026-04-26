/**
 * options.js — Settings page logic.
 *
 * Reads/writes to chrome.storage.sync:
 *   - promptBackendUrl:   full URL to /api/v1/refine
 *   - promptBackendToken: shared token (treated as sensitive)
 *
 * Security rules (from RULES.md):
 *   - Never log the token value.
 *   - Store in chrome.storage.sync so the worker can access it.
 *   - The token input is type="password" by default.
 */

"use strict";

const SEL = {
  form:       document.getElementById("settings-form"),
  urlInput:   document.getElementById("backend-url"),
  tokenInput: document.getElementById("backend-token"),
  toggleBtn:  document.getElementById("toggle-visibility"),
  statusEl:   document.getElementById("status-msg"),
  saveBtn:    document.getElementById("save-btn"),
};

// ── Load saved settings on page open ────────────────────────────────────────
chrome.storage.sync.get(["promptBackendUrl", "promptBackendToken"], (items) => {
  if (items.promptBackendUrl)   SEL.urlInput.value   = items.promptBackendUrl;
  if (items.promptBackendToken) SEL.tokenInput.value = items.promptBackendToken;
});

// ── Show / hide token ────────────────────────────────────────────────────────
SEL.toggleBtn.addEventListener("click", () => {
  const isPassword = SEL.tokenInput.type === "password";
  SEL.tokenInput.type = isPassword ? "text" : "password";
  SEL.toggleBtn.textContent = isPassword ? "🙈" : "👁";
});

// ── Save ─────────────────────────────────────────────────────────────────────
SEL.form.addEventListener("submit", (e) => {
  e.preventDefault();

  const url   = SEL.urlInput.value.trim();
  const token = SEL.tokenInput.value.trim();

  // Client-side validation
  if (!url) {
    return showStatus("Backend URL is required.", "error");
  }

  if (!isValidUrl(url)) {
    return showStatus("Backend URL must be a valid http:// or https:// URL.", "error");
  }

  if (!token) {
    return showStatus("Backend token is required.", "error");
  }

  SEL.saveBtn.disabled = true;
  SEL.saveBtn.textContent = "Saving…";

  chrome.storage.sync.set(
    { promptBackendUrl: url, promptBackendToken: token },
    () => {
      SEL.saveBtn.disabled = false;
      SEL.saveBtn.textContent = "Save Settings";

      if (chrome.runtime.lastError) {
        showStatus("Failed to save: " + chrome.runtime.lastError.message, "error");
      } else {
        showStatus("✓ Settings saved successfully.", "success");
        // Notify background worker that settings changed
        chrome.runtime.sendMessage({ type: "SETTINGS_UPDATED" }).catch(() => {
          // Worker may not be listening — that's fine
        });
      }
    }
  );
});

// ── Helpers ──────────────────────────────────────────────────────────────────

function isValidUrl(str) {
  try {
    const u = new URL(str);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function showStatus(message, type) {
  SEL.statusEl.textContent = message;
  SEL.statusEl.className = "status " + type;
  // Auto-hide success messages after 4 seconds
  if (type === "success") {
    setTimeout(() => {
      SEL.statusEl.className = "status";
    }, 4000);
  }
}
