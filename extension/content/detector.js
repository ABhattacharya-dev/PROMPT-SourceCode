/**
 * content/detector.js — Editable field detection engine.
 *
 * Watches the page for user focus on editable elements:
 *   - <input> (text-like types)
 *   - <textarea>
 *   - elements with contenteditable="true" (including "plaintext-only" and "")
 *   - elements with role="textbox" (used by Gemini, ChatGPT, Notion, etc.)
 *
 * When a qualifying field is focused, dispatches "prompt:field-active".
 * When focus leaves ALL editable fields, dispatches "prompt:field-inactive".
 *
 * Runs in the page context — no access to backend or token.
 */

"use strict";

// Input types that are text-like
const TEXT_INPUT_TYPES = new Set([
  "text", "search", "email", "url", "number", "tel", "date",
  "datetime-local", "month", "week", "time",
]);

/**
 * Return true if el is directly an editable field we should handle.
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

  // contenteditable (handles Gemini, ChatGPT, Notion, etc.)
  const ce = el.getAttribute("contenteditable");
  if (ce === "true" || ce === "plaintext-only" || ce === "") return true;

  // role="textbox" fallback (used on some sites where contenteditable is on a child)
  if (el.getAttribute("role") === "textbox") return true;

  return false;
}

/**
 * Walk up the DOM from el to find the nearest editable ancestor.
 * Returns the editable element or null if none found within MAX_DEPTH steps.
 * This handles rich editors (Gemini, ChatGPT) where focus lands on an inner
 * <p> or <span> inside a contenteditable container.
 */
function findEditableAncestor(el) {
  const MAX_DEPTH = 8;
  let node = el;
  for (let i = 0; i < MAX_DEPTH && node && node !== document.body; i++) {
    if (isEditableField(node)) return node;
    node = node.parentElement;
  }
  return null;
}

/**
 * Extract the current text value from an editable element.
 */
function getFieldText(el) {
  if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
    return el.value;
  }
  // contenteditable / role=textbox
  return el.innerText || el.textContent || "";
}

/**
 * Set text back into an editable element (used by panel.js on Accept).
 */
function setFieldText(el, text) {
  if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
    el.focus();
    if (document.execCommand) {
      el.select();
      document.execCommand("insertText", false, text);
    } else {
      el.value = text;
      el.setSelectionRange(text.length, text.length);
    }
    el.dispatchEvent(new Event("input",  { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }

  // contenteditable / role=textbox
  el.focus();
  // Select all existing content and replace
  const sel = window.getSelection();
  if (sel) {
    const range = document.createRange();
    range.selectNodeContents(el);
    sel.removeAllRanges();
    sel.addRange(range);
  }
  // execCommand is deprecated but still the most reliable cross-site method
  if (!document.execCommand("insertText", false, text)) {
    // Fallback: directly set innerText and fire events
    el.innerText = text;
    el.dispatchEvent(new Event("input",  { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

// ── Global active field tracking ─────────────────────────────────────────────
let activeField = null;
let _inactiveTimer = null;

function onFocusIn(e) {
  // composedPath() pierces shadow roots (needed for web components)
  const target = (e.composedPath && e.composedPath().length > 0)
    ? e.composedPath()[0]
    : e.target;

  // Direct match first (fast path)
  let field = isEditableField(target) ? target : null;

  // Walk up the DOM to find a contenteditable parent (handles Gemini, etc.)
  if (!field) field = findEditableAncestor(target?.parentElement);

  if (!field) return;

  clearTimeout(_inactiveTimer);
  activeField = field;

  document.dispatchEvent(
    new CustomEvent("prompt:field-active", { detail: { el: field } })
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
