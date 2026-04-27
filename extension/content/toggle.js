/**
 * content/toggle.js — Floating "Refine" toggle button.
 *
 * Appears near the active editable field when the user focuses it.
 * Clicking it opens the PROMPT panel (panel.js).
 * Disappears when focus leaves all editable fields.
 *
 * Uses Shadow DOM to isolate styles from the page.
 */

"use strict";

// ── Build toggle button (once) ────────────────────────────────────────────────
const _toggleHost = document.createElement("div");
_toggleHost.id = "prompt-toggle-host";
_toggleHost.style.cssText = [
  "position:fixed",
  "z-index:2147483646",   // one below panel
  "pointer-events:none",  // host is transparent
  "top:0", "left:0",
].join(";");

const _toggleShadow = _toggleHost.attachShadow({ mode: "closed" });

_toggleShadow.innerHTML = `
<style>
  :host { all: initial; }

  #btn {
    display: none;
    position: fixed;
    pointer-events: all;
    align-items: center;
    gap: 5px;
    padding: 5px 11px 5px 9px;
    background: #4f46e5;
    color: #fff;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    font-size: 12px;
    font-weight: 600;
    border-radius: 20px;
    border: none;
    cursor: pointer;
    box-shadow: 0 2px 12px rgba(79,70,229,0.45);
    transition: background 0.15s, transform 0.1s, opacity 0.15s;
    opacity: 0;
    user-select: none;
    white-space: nowrap;
    letter-spacing: 0.2px;
  }

  #btn.visible {
    display: flex;
    opacity: 1;
  }

  #btn:hover  { background: #6366f1; transform: scale(1.05); }
  #btn:active { transform: scale(0.97); }

  .icon { font-size: 13px; }
</style>

<button id="btn" title="Refine with PROMPT">
  <span class="icon">✦</span>
  Refine
</button>`;

const _toggleBtn = _toggleShadow.getElementById("btn");

// ── Position the toggle near a field ─────────────────────────────────────────
function positionNear(el) {
  const rect = el.getBoundingClientRect();
  const btn  = _toggleBtn.getBoundingClientRect();

  // Default: top-right corner of the field
  let top  = rect.top - 6;
  let left = rect.right - (btn.width || 72) - 4;

  // Clamp inside viewport
  top  = Math.max(8, Math.min(top,  window.innerHeight - 40));
  left = Math.max(8, Math.min(left, window.innerWidth  - 80));

  _toggleBtn.style.top  = top  + "px";
  _toggleBtn.style.left = left + "px";
}

// ── Show / hide ───────────────────────────────────────────────────────────────
function showToggle(el) {
  if (!document.body.contains(_toggleHost)) {
    document.body.appendChild(_toggleHost);
  }
  positionNear(el);
  _toggleBtn.classList.add("visible");
}

function hideToggle() {
  _toggleBtn.classList.remove("visible");
}

// ── Listen to detector events ─────────────────────────────────────────────────
document.addEventListener("prompt:field-active", (e) => {
  showToggle(e.detail.el);
});

document.addEventListener("prompt:field-inactive", () => {
  // Give the panel time to catch the click before hiding the toggle
  setTimeout(hideToggle, 250);
});

// ── Button click → open panel ─────────────────────────────────────────────────
_toggleBtn.addEventListener("mousedown", (e) => {
  // Prevent the standard browser behavior of moving focus from the text field to the button
  e.preventDefault();
});

_toggleBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  const activeEl = window.__promptDetector?.getActiveField();
  if (!activeEl) return;

  const text = window.__promptDetector.getFieldText(activeEl);
  document.dispatchEvent(
    new CustomEvent("prompt:open-panel", { detail: { el: activeEl, text } })
  );
});

// ── Reposition on scroll/resize ───────────────────────────────────────────────
window.addEventListener("scroll", () => {
  const el = window.__promptDetector?.getActiveField();
  if (el && _toggleBtn.classList.contains("visible")) positionNear(el);
}, { passive: true });

window.addEventListener("resize", () => {
  const el = window.__promptDetector?.getActiveField();
  if (el && _toggleBtn.classList.contains("visible")) positionNear(el);
}, { passive: true });
