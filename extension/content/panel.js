/**
 * content/panel.js — Refinement panel with preview and Accept/Reject.
 *
 * Flow:
 *   1.  User clicks the toggle → "prompt:open-panel" event fires.
 *   2.  Panel slides in showing the original text + instruction input.
 *   3.  User types instruction and clicks "Refine" (or presses Ctrl+Enter).
 *   4.  Panel shows loading state → sends REFINE_REQUEST to service worker.
 *   5a. On success → preview pane shows refined text with Accept / Try Again.
 *   5b. On error   → inline error message, allows retry.
 *   6.  Accept → applies refined text to the original field, panel closes.
 *   6b. Reject → discards refined text, returns to instruction input.
 *
 * Shadow DOM used throughout for full CSS isolation from the host page.
 */

"use strict";

// ── Constants ─────────────────────────────────────────────────────────────────
const PANEL_ID  = "prompt-panel-host";
const ANIM_MS   = 220;

// ── Build panel DOM (once) ────────────────────────────────────────────────────
const _panelHost   = document.createElement("div");
_panelHost.id      = PANEL_ID;

const _panelShadow = _panelHost.attachShadow({ mode: "closed" });

_panelShadow.innerHTML = `
<style>
  /* ── Reset ────────────────────────────────────────────────────────── */
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  /* ── Overlay ─────────────────────────────────────────────────────── */
  #overlay {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.4);
    backdrop-filter: blur(2px);
    z-index: 2147483645;
    opacity: 0;
    pointer-events: none;
    transition: opacity ${ANIM_MS}ms ease;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    padding-bottom: 24px;
  }

  #overlay.open { opacity: 1; pointer-events: auto; }

  /* ── Panel card ──────────────────────────────────────────────────── */
  #panel {
    width: min(520px, calc(100vw - 32px));
    background: #111119;
    border: 1px solid #2e2e42;
    border-radius: 16px;
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    color: #e2e2f0;
    transform: translateY(24px);
    transition: transform ${ANIM_MS}ms ease;
    box-shadow: 0 24px 64px rgba(0,0,0,0.6);
  }

  #overlay.open #panel { transform: translateY(0); }

  /* ── Header ──────────────────────────────────────────────────────── */
  #header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 18px 14px 18px;
    border-bottom: 1px solid #2e2e42;
    background: #16161f;
  }

  #header-left {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  #logo-badge {
    width: 24px; height: 24px;
    background: #4f46e5;
    border-radius: 6px;
    display: flex; align-items: center; justify-content: center;
    font-size: 13px; font-weight: 800; color: #fff;
  }

  #title {
    font-size: 14px;
    font-weight: 700;
    letter-spacing: -0.2px;
  }

  #model-badge {
    font-size: 10px;
    font-weight: 600;
    color: #8888aa;
    background: #1f1f2e;
    border: 1px solid #2e2e42;
    border-radius: 99px;
    padding: 2px 7px;
    letter-spacing: 0.4px;
  }

  #close-btn {
    background: none;
    border: none;
    color: #8888aa;
    cursor: pointer;
    font-size: 18px;
    padding: 2px 4px;
    border-radius: 4px;
    transition: color 0.15s;
    line-height: 1;
  }
  #close-btn:hover { color: #e2e2f0; }

  /* ── Body ────────────────────────────────────────────────────────── */
  #body { padding: 18px; display: flex; flex-direction: column; gap: 14px; }

  /* ── Original text preview ───────────────────────────────────────── */
  #original-section {}
  .section-label {
    font-size: 11px;
    font-weight: 600;
    color: #8888aa;
    text-transform: uppercase;
    letter-spacing: 0.6px;
    margin-bottom: 6px;
  }

  #original-text {
    font-size: 13px;
    color: #aaaacc;
    background: #0d0d14;
    border: 1px solid #2e2e42;
    border-radius: 8px;
    padding: 10px 12px;
    max-height: 80px;
    overflow-y: auto;
    white-space: pre-wrap;
    word-break: break-word;
    line-height: 1.5;
  }

  /* ── Instruction input ───────────────────────────────────────────── */
  #instruction-area {
    width: 100%;
    background: #0d0d14;
    border: 1px solid #2e2e42;
    border-radius: 8px;
    color: #e2e2f0;
    font-family: inherit;
    font-size: 14px;
    padding: 10px 12px;
    resize: vertical;
    min-height: 70px;
    outline: none;
    transition: border-color 0.15s;
  }
  #instruction-area:focus { border-color: #6366f1; box-shadow: 0 0 0 3px rgba(99,102,241,0.12); }
  #instruction-area::placeholder { color: #4a4a66; }

  /* ── Modifiers ───────────────────────────────────────────────────── */
  #modifiers-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
  }
  .mod-chip {
    background: #1f1f2e;
    color: #a0a0c0;
    border: 1px solid #2e2e42;
    border-radius: 12px;
    font-size: 11px;
    padding: 4px 10px;
    cursor: pointer;
    user-select: none;
    transition: all 0.15s ease;
  }
  .mod-chip:hover { border-color: #6366f1; color: #e2e2f0; }
  .mod-chip.active {
    background: rgba(99,102,241,0.2);
    border-color: #6366f1;
    color: #818cf8;
    font-weight: 600;
  }


  /* ── Refine button ───────────────────────────────────────────────── */
  #refine-btn {
    width: 100%;
    background: #4f46e5;
    color: #fff;
    border: none;
    border-radius: 8px;
    font-size: 14px;
    font-weight: 600;
    padding: 11px;
    cursor: pointer;
    transition: background 0.15s, transform 0.1s, opacity 0.15s;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
  }
  #refine-btn:hover:not(:disabled)  { background: #6366f1; }
  #refine-btn:active:not(:disabled) { transform: scale(0.98); }
  #refine-btn:disabled { opacity: 0.5; cursor: not-allowed; }

  .spinner {
    width: 14px; height: 14px;
    border: 2px solid rgba(255,255,255,0.3);
    border-top-color: #fff;
    border-radius: 50%;
    animation: spin 0.6s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }

  /* ── Error message ───────────────────────────────────────────────── */
  #error-msg {
    display: none;
    background: rgba(239,68,68,0.08);
    border: 1px solid rgba(239,68,68,0.3);
    border-radius: 8px;
    color: #fca5a5;
    font-size: 12.5px;
    padding: 10px 12px;
    line-height: 1.5;
  }
  #error-msg.visible { display: block; }

  /* ── Preview section ─────────────────────────────────────────────── */
  #preview-section { display: none; flex-direction: column; gap: 12px; }
  #preview-section.visible { display: flex; }

  #refined-text {
    font-size: 13.5px;
    color: #c8c8e8;
    background: rgba(99,102,241,0.06);
    border: 1px solid rgba(99,102,241,0.25);
    border-radius: 8px;
    padding: 12px 14px;
    max-height: 160px;
    overflow-y: auto;
    white-space: pre-wrap;
    word-break: break-word;
    line-height: 1.6;
  }

  /* ── Follow-up ───────────────────────────────────────────────────── */
  #followup-container {
    display: flex;
    gap: 8px;
    margin-top: 4px;
    margin-bottom: 4px;
  }
  #followup-area {
    flex: 1;
    background: #0a0a0f;
    border: 1px solid #2e2e42;
    border-radius: 8px;
    color: #e2e2f0;
    font-family: inherit;
    font-size: 12px;
    padding: 8px 10px;
    resize: none;
    outline: none;
    height: 34px;
  }
  #followup-area:focus { border-color: #6366f1; }
  
  #followup-btn {
    background: #4f46e5;
    color: #fff;
    border: none;
    border-radius: 8px;
    width: 34px;
    height: 34px;
    cursor: pointer;
    font-weight: bold;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  #followup-btn:hover:not(:disabled) { background: #6366f1; }
  #followup-btn:disabled { opacity: 0.5; cursor: not-allowed; }

  /* ── Accept / Reject row ─────────────────────────────────────────── */
  #action-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }

  .btn-action {
    padding: 10px;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    border: none;
    transition: background 0.15s, transform 0.1s;
  }
  .btn-action:active { transform: scale(0.97); }

  #accept-btn {
    background: #22c55e;
    color: #fff;
  }
  #accept-btn:hover { background: #16a34a; }

  #reject-btn {
    background: #1f1f2e;
    color: #8888aa;
    border: 1px solid #2e2e42;
  }
  #reject-btn:hover { background: #2a2a3e; color: #e2e2f0; }

  /* ── Footer hint ─────────────────────────────────────────────────── */
  #footer-hint {
    text-align: center;
    font-size: 11px;
    color: #4a4a66;
    padding-bottom: 2px;
  }
</style>

<div id="overlay">
  <div id="panel" role="dialog" aria-modal="true" aria-label="PROMPT Refine Panel">

    <!-- Header -->
    <div id="header">
      <div id="header-left">
        <div id="logo-badge">P</div>
        <span id="title">PROMPT</span>
        <span id="model-badge">gemini</span>
      </div>
      <button id="close-btn" title="Close (Esc)">✕</button>
    </div>

    <!-- Body -->
    <div id="body">

      <!-- Original text (collapsed preview) -->
      <div id="original-section">
        <div class="section-label">Original text</div>
        <div id="original-text"></div>
      </div>

      <!-- Instruction input + Refine button -->
      <div id="input-section">
        <textarea
          id="instruction-area"
          placeholder="How should I refine this? (e.g. Make it more formal, Fix grammar, Make it shorter…)"
          maxlength="500"
          rows="3"
        ></textarea>
        
        <div id="modifiers-row">
           <button class="mod-chip" data-id="promptify">Promptify</button>
           <button class="mod-chip" data-id="image_gen">Image Generation</button>
           <button class="mod-chip" data-id="gen_z">GenZ Voice</button>
           <button class="mod-chip" data-id="shorten">Shorten</button>
           <button class="mod-chip" data-id="elaborate">Elaborate</button>
        </div>

        <div style="margin-top:10px">
          <button id="refine-btn">✦ Refine</button>
        </div>
        <div id="error-msg"></div>
      </div>

      <!-- Preview (shown after refine) -->
      <div id="preview-section">
        <div>
          <div class="section-label">Refined text</div>
          <div id="refined-text"></div>
        </div>

        <div id="followup-container">
          <textarea id="followup-area" placeholder="Modify this result with custom prompt..."></textarea>
          <button id="followup-btn" title="Refine further">➤</button>
        </div>

        <div id="action-row">
          <button id="accept-btn" class="btn-action">✓ Accept</button>
          <button id="reject-btn" class="btn-action">↩ Reject (Start over)</button>
        </div>
      </div>

      <div id="footer-hint">Ctrl+Enter to refine · Esc to close</div>
    </div>

  </div>
</div>`;

// ── Element refs ─────────────────────────────────────────────────────────────
const el = {
  overlay:     _panelShadow.getElementById("overlay"),
  modelBadge:  _panelShadow.getElementById("model-badge"),
  closeBtn:    _panelShadow.getElementById("close-btn"),
  originalText:_panelShadow.getElementById("original-text"),
  instruction: _panelShadow.getElementById("instruction-area"),
  refineBtn:   _panelShadow.getElementById("refine-btn"),
  errorMsg:    _panelShadow.getElementById("error-msg"),
  previewSec:  _panelShadow.getElementById("preview-section"),
  refinedText: _panelShadow.getElementById("refined-text"),
  acceptBtn:   _panelShadow.getElementById("accept-btn"),
  rejectBtn:   _panelShadow.getElementById("reject-btn"),
  modChips:    _panelShadow.querySelectorAll(".mod-chip"),
  followArea:  _panelShadow.getElementById("followup-area"),
  followBtn:   _panelShadow.getElementById("followup-btn"),
};

// ── State ─────────────────────────────────────────────────────────────────────
let _targetField = null;   // the editable element to write back into
let _isOpen      = false;
let _isLoading   = false;
let _activeModifiers = new Set();


// ── Open panel ────────────────────────────────────────────────────────────────
function openPanel(fieldEl, originalText) {
  if (_isOpen) return;

  _targetField = fieldEl;
  _isOpen      = true;

  el.originalText.textContent = originalText || "(empty)";
  el.instruction.value        = "";
  el.errorMsg.textContent     = "";
  el.errorMsg.classList.remove("visible");
  el.previewSec.classList.remove("visible");
  el.refinedText.textContent  = "";
  el.followArea.value         = "";
  el.modelBadge.textContent   = "gemini";
  _activeModifiers.clear();
  el.modChips.forEach(chip => {
    chip.classList.remove("active");
    chip.style.opacity = "1";
    chip.style.pointerEvents = "auto";
  });
  el.instruction.disabled = false;
  setLoading(false);

  // Mount host
  if (!document.body.contains(_panelHost)) {
    document.body.appendChild(_panelHost);
  }

  // Trigger animation
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      el.overlay.classList.add("open");
      setTimeout(() => el.instruction.focus(), ANIM_MS);
    });
  });
}

// ── Close panel ───────────────────────────────────────────────────────────────
function closePanel() {
  if (!_isOpen) return;
  el.overlay.classList.remove("open");
  setTimeout(() => {
    _isOpen      = false;
    _targetField = null;
  }, ANIM_MS);
}

// ── Loading state ─────────────────────────────────────────────────────────────
function setLoading(loading) {
  _isLoading = loading;
  if (loading) {
    el.refineBtn.disabled     = true;
    el.refineBtn.innerHTML    = `<div class="spinner"></div> Refining…`;
    el.instruction.disabled   = true;
    el.followBtn.disabled     = true;
    el.followBtn.innerHTML    = `<div class="spinner" style="width:10px;height:10px"></div>`;
    el.followArea.disabled    = true;
    el.modChips.forEach(c => c.style.pointerEvents = "none");
  } else {
    el.refineBtn.disabled     = false;
    el.refineBtn.innerHTML    = "✦ Refine";
    el.followBtn.disabled     = false;
    el.followBtn.innerHTML    = "➤";
    el.followArea.disabled    = false;
    updateInputState();
  }
}

// ── Update Input State (Mutually Exclusive) ───────────────────────────────────
function updateInputState() {
  const hasText = el.instruction.value.trim().length > 0;
  const hasChip = _activeModifiers.size > 0;

  if (hasChip) {
    el.instruction.disabled = true;
    el.modChips.forEach(c => {
      c.style.opacity = "1";
      c.style.pointerEvents = "auto";
    });
  } else if (hasText) {
    el.instruction.disabled = false;
    el.modChips.forEach(c => {
      c.style.opacity = "0.4";
      c.style.pointerEvents = "none";
    });
  } else {
    el.instruction.disabled = false;
    el.modChips.forEach(c => {
      c.style.opacity = "1";
      c.style.pointerEvents = "auto";
    });
  }
}

// ── Show error ────────────────────────────────────────────────────────────────
function showError(message) {
  el.errorMsg.textContent = "⚠ " + message;
  el.errorMsg.classList.add("visible");
  el.previewSec.classList.remove("visible");
}

// ── Trigger refine ────────────────────────────────────────────────────────────
function triggerRefine(isFollowUp = false) {
  if (_isLoading) return;

  const prompt = isFollowUp 
    ? el.refinedText.textContent 
    : (window.__promptDetector?.getFieldText(_targetField) || el.originalText.textContent);

  const instruction = isFollowUp 
    ? el.followArea.value.trim() 
    : el.instruction.value.trim();

  // If there are no modifiers selected AND no valid instruction, we can't refine
  if (!instruction && _activeModifiers.size === 0) {
    showError("Please enter a refinement instruction or select a preset option.");
    return;
  }

  if (!prompt || prompt === "(empty)") {
    showError("The field is empty — nothing to refine.");
    return;
  }

  // Clear previous error / preview if NOT following up
  el.errorMsg.classList.remove("visible");
  if (!isFollowUp) el.previewSec.classList.remove("visible");
  
  setLoading(true);

  const formatModifiers = Array.from(_activeModifiers);

  // Send to service worker
  chrome.runtime.sendMessage(
    { type: "REFINE_REQUEST", prompt, instruction, modifiers: formatModifiers },
    (response) => {
      setLoading(false);

      if (!response) {
        showError("No response from PROMPT service. Try reloading the page.");
        return;
      }

      if (!response.ok) {
        const userMsg = friendlyError(response.code, response.error);
        showError(userMsg);
        return;
      }

      // Show preview
      el.refinedText.textContent = response.refined;
      if (response.model) el.modelBadge.textContent = response.model;
      el.previewSec.classList.add("visible");
      
      // Clear follow up box if it was a success
      if (isFollowUp) {
        el.followArea.value = "";
      }
    }
  );
}

// ── Accept refined text ───────────────────────────────────────────────────────
function acceptRefined() {
  const text = el.refinedText.textContent;
  if (!text || !_targetField) return;

  window.__promptDetector?.setFieldText(_targetField, text);
  closePanel();
}

// ── Map error codes to friendly messages ──────────────────────────────────────
function friendlyError(code, fallback) {
  const map = {
    NOT_CONFIGURED:   "PROMPT is not configured. Click the extension icon → Settings.",
    UNAUTHORIZED:     "Backend token is incorrect. Check your PROMPT settings.",
    RATE_LIMITED:     "Too many requests — please wait a moment and try again.",
    PROVIDER_TIMEOUT: "The AI took too long to respond. Please try again.",
    PROVIDER_ERROR:   "The AI couldn't process this text. Try rephrasing your instruction.",
    NETWORK_ERROR:    "Cannot reach the PROMPT backend. Check that it is running.",
    EMPTY_PROMPT:     "The field is empty — nothing to refine.",
  };
  return map[code] || fallback || "An unexpected error occurred.";
}

// ── Event listeners ───────────────────────────────────────────────────────────

// Listen for panel open event from toggle.js
document.addEventListener("prompt:open-panel", (e) => {
  openPanel(e.detail.el, e.detail.text);
});

// Close button
el.closeBtn.addEventListener("click", closePanel);

// Click outside panel → close
el.overlay.addEventListener("click", (e) => {
  if (e.target === el.overlay) closePanel();
});

// Refine button
el.refineBtn.addEventListener("click", () => triggerRefine(false));
el.followBtn.addEventListener("click", () => triggerRefine(true));

// Modifier chips
el.modChips.forEach(chip => {
  chip.addEventListener("click", () => {
    if (chip.style.pointerEvents === "none") return;

    const id = chip.dataset.id;
    if (_activeModifiers.has(id)) {
      _activeModifiers.delete(id);
      chip.classList.remove("active");
    } else {
      _activeModifiers.clear();
      el.modChips.forEach(c => c.classList.remove("active"));
      _activeModifiers.add(id);
      chip.classList.add("active");
    }
    updateInputState();
  });
});

// Typing in instruction
el.instruction.addEventListener("input", updateInputState);

// Ctrl+Enter in instruction textarea → refine
el.instruction.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    triggerRefine(false);
  }
});

// Enter in follow up textarea → refine (since it's a small box)
el.followArea.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    triggerRefine(true);
  }
});

// Escape → close
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && _isOpen) closePanel();
});

// Accept / Reject
el.acceptBtn.addEventListener("click", acceptRefined);
el.rejectBtn.addEventListener("click", () => {
  // Go back to instruction input (keep original text shown)
  el.previewSec.classList.remove("visible");
  el.errorMsg.classList.remove("visible");
  el.followArea.value = "";
  updateInputState();
  if (!el.instruction.disabled) {
    el.instruction.focus();
  }
});
