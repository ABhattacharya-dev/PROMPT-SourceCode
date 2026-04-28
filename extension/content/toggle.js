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

const _toggleImgRefine = chrome.runtime.getURL("images/refine.png");

_toggleShadow.innerHTML = `
<style>
  :host { all: initial; }

  #btn {
    display: none;
    position: fixed;
    pointer-events: all;
    align-items: center;
    gap: 6px;
    padding: 7px 12px;
    background: linear-gradient(96deg, #3760ff 0%, #7572ff 100%);
    color: #f4f6ff;
    font-family: "Plus Jakarta Sans", "Segoe UI", sans-serif;
    font-size: 12px;
    font-weight: 700;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    cursor: pointer;
    box-shadow: 0 10px 20px rgba(58, 86, 246, 0.28);
    transition: filter 0.15s, transform 0.1s, opacity 0.15s;
    opacity: 0;
    user-select: none;
    white-space: nowrap;
    letter-spacing: 0.01em;
  }

  #btn.visible {
    display: flex;
    opacity: 1;
  }

  #btn:hover  { filter: brightness(1.04); transform: translateY(-1px); }
  #btn:active { transform: scale(0.97); }

  .icon {
    width: 14px;
    height: 14px;
    display: inline-grid;
    place-items: center;
  }

  .icon img {
    width: 14px;
    height: 14px;
    object-fit: contain;
  }
</style>

<button id="btn" title="Refine with PROMPT">
  <span class="icon"><img src="${_toggleImgRefine}" alt=""></span>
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
