/**
 * content/detector.js — Editable field detection engine.
 *
 * Watches the page for user focus on editable elements:
 *   - <input> (text, search, email, url, password excluded)
 *   - <textarea>
 *   - elements with contenteditable="true" (including "plaintext-only")
 *
 * When a qualifying field is focused, dispatches a custom event
 * "prompt:field-active" with the element reference so toggle.js can react.
 *
 * When focus leaves ALL editable fields, dispatches "prompt:field-inactive".
 *
 * Runs in the page context — no access to backend or token.
 */

"use strict";

// Input types that are text-like (exclude checkboxes, radios, file, etc.)
const TEXT_INPUT_TYPES = new Set([
  "text", "search", "email", "url", "number", "tel", "date",
  "datetime-local", "month", "week", "time",
]);

/**
 * Return true if the element is an editable field we should handle.
 */
function isEditableField(el) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;

  // <textarea>
  if (el.tagName === "TEXTAREA") return !el.disabled && !el.readOnly;

  // <input type="text|search|...">
  if (el.tagName === "INPUT") {
    const type = (el.type || "text").toLowerCase();
    return TEXT_INPUT_TYPES.has(type) && !el.disabled && !el.readOnly;
  }

  // contenteditable
  const ce = el.getAttribute("contenteditable");
  return ce === "true" || ce === "plaintext-only" || ce === "";
}

/**
 * Extract the current text value from an editable element.
 */
function getFieldText(el) {
  if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
    return el.value;
  }
  // contenteditable
  return el.innerText || el.textContent || "";
}

/**
 * Set text back into an editable element (used by panel.js on Accept).
 */
function setFieldText(el, text) {
  if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
    el.focus();
    // Use execCommand for undo-stack compatibility where available
    if (document.execCommand) {
      el.select();
      document.execCommand("insertText", false, text);
    } else {
      const start = el.selectionStart;
      const end   = el.selectionEnd;
      el.value =
        el.value.substring(0, 0) + text + el.value.substring(el.value.length);
      el.setSelectionRange(text.length, text.length);
    }
    // Trigger input/change events so frameworks (React, Vue) pick up the change
    el.dispatchEvent(new Event("input",  { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }

  // contenteditable
  el.focus();
  const sel = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(el);
  sel.removeAllRanges();
  sel.addRange(range);
  document.execCommand("insertText", false, text);
}

// ── Global active field tracking ─────────────────────────────────────────────
let activeField = null;

// Use a small delay so clicking the toggle/panel doesn't accidentally dismiss
let _inactiveTimer = null;

function onFocusIn(e) {
  const el = (e.composedPath && e.composedPath().length > 0) ? e.composedPath()[0] : e.target;
  if (!isEditableField(el)) return;

  clearTimeout(_inactiveTimer);
  activeField = el;

  document.dispatchEvent(
    new CustomEvent("prompt:field-active", { detail: { el } })
  );
}

function onFocusOut(e) {
  if (!activeField) return;

  // Delay so clicks on the PROMPT toggle/panel don't kill the active state
  _inactiveTimer = setTimeout(() => {
    activeField = null;
    document.dispatchEvent(new CustomEvent("prompt:field-inactive"));
  }, 200);
}

document.addEventListener("focusin",  onFocusIn,  true);
document.addEventListener("focusout", onFocusOut, true);

// ── Public API for other content scripts ─────────────────────────────────────
window.__promptDetector = { getFieldText, setFieldText, getActiveField: () => activeField };
