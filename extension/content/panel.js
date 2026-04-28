/**
 * content/panel.js — Refinement panel with preview and Accept/Reject.
 */

"use strict";

const PANEL_ID = "prompt-panel-host";
const ANIM_MS = 220;

// Inject Google Fonts into the host document (not shadow DOM — it can't load external sheets)
(function injectFont() {
  if (document.getElementById("prompt-font-plus-jakarta")) return;
  const link = document.createElement("link");
  link.id = "prompt-font-plus-jakarta";
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap";
  (document.head || document.documentElement).appendChild(link);
})();

// Resolve extension asset URLs once (used in the shadow DOM template below)
const _imgGemini = chrome.runtime.getURL("images/gemini.png");
const _imgRefine = chrome.runtime.getURL("images/refine.png");

const _panelHost = document.createElement("div");
_panelHost.id = PANEL_ID;
const _panelShadow = _panelHost.attachShadow({ mode: "closed" });

_panelShadow.innerHTML = `
<style>
  :host {
    --page-top: #0c1638;
    --page-bottom: #13205a;
    --panel-bg: #f8f9ff;
    --panel-bg-2: #f4f6ff;
    --line: #e2e7f8;
    --line-soft: #edf1fe;
    --text-strong: #161d3d;
    --text-muted: #7f88a8;
    --accent: #4663ff;
    --accent-2: #6c78f7;
    --danger: #cf3240;
    --success: #2a9b6d;
    --radius-lg: 26px;
    --radius-md: 16px;
    --radius-sm: 12px;
  }
  
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  #overlay {
    position: fixed;
    inset: 0;
    z-index: 2147483645;
    opacity: 0;
    pointer-events: none;
    transition: opacity ${ANIM_MS}ms ease;
    background: rgba(8, 14, 40, 0.52);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    font-family: "Plus Jakarta Sans", "Segoe UI", sans-serif;
    color: var(--text-strong);
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }
  
  #overlay.open { opacity: 1; pointer-events: auto; }

  .app-shell {
    width: 100%;
    display: flex;
    justify-content: center;
    padding: 0;
    position: relative;
  }

  .panel {
    width: min(680px, 100%);
    background: linear-gradient(180deg, var(--panel-bg) 0%, var(--panel-bg-2) 100%);
    border: 1px solid var(--line);
    border-radius: 22px 22px 0 0;
    box-shadow: 0 -8px 40px rgba(8, 14, 36, 0.22);
    padding: 16px 18px 28px;
    max-height: 90vh;
    overflow-y: auto;
    transform: translateY(100%);
    transition: transform ${ANIM_MS}ms cubic-bezier(0.32, 0.72, 0, 1);
  }

  #overlay.open .panel {
    transform: translateY(0);
  }

  .panel-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding-bottom: 10px;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .brand h1 {
    margin: 0;
    font-size: clamp(21px, 2.7vw, 30px);
    font-weight: 800;
    letter-spacing: 0.01em;
  }

  .brand-spark {
    width: 24px;
    height: 24px;
    display: inline-grid;
    place-items: center;
  }

  .brand-spark svg {
    width: 100%;
    height: 100%;
  }

  .header-actions {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .powered-pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    background: transparent;
    border: 0;
    border-radius: 10px;
    padding: 0;
    box-shadow: none;
  }

  .powered-label {
    display: block;
    font-size: 10px;
    color: #565f7f;
    margin-bottom: 1px;
    text-align: right;
  }

  .powered-pill strong {
    font-size: 14px;
    letter-spacing: 0.01em;
  }

  .gemini-logo {
    width: 22px;
    height: 22px;
    object-fit: contain;
    display: inline-block;
    vertical-align: middle;
  }
  

  #close-btn {
    background: transparent;
    border: 0;
    color: #6f79a0;
    cursor: pointer;
    font-size: 20px;
    line-height: 1;
    width: 28px;
    height: 28px;
    border-radius: 6px;
    display: grid;
    place-items: center;
    transition: color 0.15s ease, background-color 0.15s ease;
  }

  #close-btn:hover {
    color: #1b264e;
    background: #eef2ff;
  }

  .screen {
    display: none;
  }

  .screen.is-active {
    display: block;
    animation: contentIn 0.45s ease;
  }

  .section-block {
    margin-top: 12px;
  }

  .section-title {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
  }

  .section-title h2 {
    margin: 0;
    font-size: clamp(16px, 2.1vw, 22px);
    font-weight: 700;
    letter-spacing: 0.003em;
  }

  .section-title h2 small {
    font-size: 0.65em;
    color: var(--text-muted);
    font-weight: 600;
  }

  .icon-badge {
    width: 20px;
    height: 20px;
    color: var(--accent);
    flex: 0 0 auto;
  }

  .icon-badge svg {
    width: 100%;
    height: 100%;
  }

  .readonly-field {
    display: flex;
    align-items: flex-start;
    gap: 9px;
    min-height: 52px;
    max-height: 86px;
    overflow-y: auto;
    border-radius: 12px;
    border: 1px solid var(--line-soft);
    background: linear-gradient(180deg, #eceff8 0%, #e4e8f4 100%);
    color: #8c95ac;
    padding: 10px 12px;
  }

  .readonly-field p {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
    white-space: pre-wrap;
    word-break: break-word;
  }

  .inline-icon {
    width: 16px;
    height: 16px;
    color: #9098ad;
    flex: 0 0 auto;
    margin-top: 2px;
  }

  .inline-icon svg {
    width: 100%;
    height: 100%;
  }

  .instruction-box {
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: #f8faff;
    padding: 12px;
    transition: border-color 0.2s ease, box-shadow 0.2s ease;
  }

  .instruction-box:focus-within {
    border-color: var(--line);
    box-shadow: none;
  }

  .instruction-box.is-locked {
    background: linear-gradient(180deg, #f2f4fb 0%, #ebeffa 100%);
  }

  textarea {
    width: 100%;
    min-height: 92px;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--text-strong);
    font: inherit;
    font-size: 14px;
    font-weight: 600;
    line-height: 1.4;
    padding: 0;
    resize: none;
    transition: color 0.2s ease;
  }

  textarea:focus {
    outline: none;
    box-shadow: none;
  }

  textarea[readonly] {
    color: #6a7393;
    cursor: not-allowed;
  }

  textarea:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  textarea::placeholder,
  input::placeholder {
    color: #a0aac2;
  }

  input:focus,
  .goal-select:focus-visible {
    outline: none;
    border-color: #8ea1ff;
    box-shadow: 0 0 0 4px rgba(76, 104, 255, 0.12);
  }

  .chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 10px;
  }

  .chip {
    border: 1px solid #dde4fb;
    background: linear-gradient(180deg, #fcfdff 0%, #f1f4fc 100%);
    color: #5f6781;
    padding: 7px 12px;
    border-radius: 999px;
    font: inherit;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.18s ease;
  }

  .chip:hover {
    transform: translateY(-1px);
    border-color: #becaf9;
    color: #31407d;
  }

  .chip.active {
    background: linear-gradient(90deg, rgba(63, 92, 253, 0.12), rgba(128, 120, 255, 0.14));
    border-color: rgba(73, 99, 255, 0.45);
    color: #3549a2;
  }

  .primary-row {
    display: flex;
    justify-content: flex-end;
    margin-top: 12px;
  }

  .btn {
    border: 0;
    border-radius: 12px;
    font: inherit;
    font-size: 18px;
    font-weight: 700;
    letter-spacing: 0.01em;
    line-height: 1;
    padding: 10px 18px;
    cursor: pointer;
    transition: transform 0.2s ease, box-shadow 0.2s ease, opacity 0.2s ease, filter 0.2s ease;
  }

  .btn:hover:not(:disabled) {
    transform: translateY(-1px);
  }

  .btn:active:not(:disabled) {
    transform: translateY(0);
  }

  .btn:disabled {
    opacity: 0.65;
    cursor: not-allowed;
  }

  .btn-refine {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    color: #f4f6ff;
    background: linear-gradient(96deg, #3760ff 0%, #7572ff 100%);
    box-shadow: 0 12px 22px rgba(58, 86, 246, 0.3);
  }

  .btn-spark {
    width: 16px;
    height: 16px;
    display: inline-grid;
    place-items: center;
  }

  .btn-spark svg {
    width: 100%; height: 100%; fill: currentColor;
  }

  .goal-select {
    width: 100%;
    border-radius: var(--radius-md);
    border: 1px solid #d6def8;
    background: linear-gradient(180deg, #fafdff 0%, #f4f7ff 100%);
    min-height: 50px;
    text-align: left;
    padding: 10px 14px;
    font: inherit;
    font-size: 14px;
    font-weight: 600;
    color: #7782a0;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    cursor: default;
  }

  .goal-select.is-picked {
    color: #2d396d;
  }

  .goal-display {
    pointer-events: none;
  }

  .refined-box {
    position: relative;
    min-height: 150px;
    max-height: 250px;
    overflow-y: auto;
    border-radius: var(--radius-md);
    border: 2px solid #4f67ff;
    background: linear-gradient(180deg, #fafcff 0%, #f4f7ff 100%);
    padding: 14px;
  }

  .refined-box p {
    margin: 0;
    color: #2d396d;
    font-size: 14px;
    font-weight: 600;
    line-height: 1.45;
    white-space: pre-wrap;
    word-break: break-word;
  }

  .copy-btn {
    position: absolute;
    top: 10px;
    right: 10px;
    width: 30px;
    height: 30px;
    border-radius: 10px;
    border: 1px solid #d7dff9;
    background: #fff;
    color: #4861f6;
    display: inline-grid;
    place-items: center;
    cursor: pointer;
    transition: transform 0.2s ease, background-color 0.2s ease;
  }

  .copy-btn svg {
    width: 14px; height: 14px; fill: currentColor;
  }

  .copy-btn:hover {
    transform: translateY(-1px);
    background: #f2f6ff;
  }

  .result-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 12px;
  }

  .result-actions-right {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-left: auto;
  }

  .btn-outline,
  .btn-accept,
  .btn-reject {
    font-size: 13px;
    font-weight: 700;
    border-radius: 10px;
    padding: 9px 13px;
  }

  .btn-outline {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border: 2px solid #ced8fb;
    color: #4a63f3;
    background: linear-gradient(180deg, #ffffff 0%, #f7f9ff 100%);
  }

  .btn-accept {
    color: #fff;
    background: linear-gradient(95deg, #3e5bf1 0%, #5d73ff 100%);
    box-shadow: none;
  }

  .btn-reject {
    color: #fff;
    background: linear-gradient(90deg, #c82037 0%, #dd4a57 100%);
    box-shadow: none;
  }

  .again-icon {
    width: 14px;
    height: 14px;
    display: inline-grid;
    place-items: center;
  }

  .again-icon svg { width: 100%; height: 100%; fill: currentColor; }

  .status-line {
    min-height: 24px;
    margin: 8px 2px 0;
    font-size: 12px;
    font-weight: 700;
    color: #5d698e;
  }

  .status-line.success {
    color: var(--success);
  }

  .status-line.error {
    color: var(--danger);
  }

  .modify-row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 10px;
  }

  input {
    width: 100%;
    height: 46px;
    border-radius: var(--radius-md);
    border: 1px solid var(--line);
    background: linear-gradient(180deg, #fafdff 0%, #f2f6ff 100%);
    color: var(--text-strong);
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    padding: 0 12px;
    transition: border-color 0.2s ease, box-shadow 0.2s ease;
  }

  input:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .send-btn {
    width: 46px;
    border: 1px solid #d4dcfb;
    background: linear-gradient(180deg, #ffffff 0%, #f4f7ff 100%);
    border-radius: var(--radius-md);
    display: inline-grid;
    place-items: center;
    cursor: pointer;
    transition: transform 0.18s ease, border-color 0.18s ease;
  }

  .send-btn:hover:not(:disabled) {
    transform: translateY(-1px);
    border-color: #a7b8f8;
  }

  .send-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .send-btn svg {
    width: 16px; height: 16px; fill: #4a63f3;
  }

  .info-note {
    margin-top: 10px;
    border-radius: var(--radius-md);
    border: 1px solid var(--line-soft);
    background: linear-gradient(180deg, #f0f3fb 0%, #e9edf9 100%);
    color: #7c86a2;
    min-height: 56px;
    padding: 10px 12px;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .info-dot {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: 1px solid #9ba7ca;
    color: #7f8aac;
    display: inline-grid;
    place-items: center;
    font-size: 10px;
    font-weight: 800;
    flex: 0 0 auto;
  }

  .info-note p {
    margin: 0;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.4;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .reveal {
    opacity: 0;
    transform: translateY(8px);
    animation: revealIn 0.48s ease forwards;
    animation-delay: var(--delay, 0s);
  }

  @keyframes contentIn {
    from {
      opacity: 0;
      transform: translateY(7px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @keyframes revealIn {
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  .spinner {
    width: 18px;
    height: 18px;
    border: 3px solid rgba(255, 255, 255, 0.35);
    border-top-color: #ffffff;
    border-radius: 50%;
    animation: spin 0.6s linear infinite;
  }

  @keyframes spin {
    to { transform: rotate(360deg); }
  }

  @media (max-width: 840px) {
    .panel {
      width: min(560px, 100%);
      padding: 12px;
    }

    .panel-header {
      flex-wrap: wrap;
    }

    .brand h1 {
      font-size: clamp(20px, 6vw, 26px);
    }

    .section-title h2 {
      font-size: clamp(16px, 5vw, 21px);
    }

    .readonly-field p,
    textarea,
    .goal-select,
    input {
      font-size: 13px;
    }

    .btn {
      font-size: 16px;
    }
  }

  @media (max-width: 580px) {
    .header-actions {
      width: 100%;
      justify-content: space-between;
    }

    .powered-pill {
      flex-grow: 1;
    }

    .readonly-field {
      min-height: 68px;
      padding: 10px 14px;
    }

    textarea {
      min-height: 86px;
    }

    .chip {
      font-size: 11px;
      padding: 6px 10px;
    }

    .primary-row {
      justify-content: stretch;
    }

    .btn-refine {
      width: 100%;
      justify-content: center;
    }

    .result-actions {
      display: flex;
      flex-direction: column;
      align-items: stretch;
    }

    .result-actions-right {
      width: 100%;
      margin-left: 0;
      display: grid;
      grid-template-columns: 1fr;
    }

    .btn-outline,
    .btn-accept,
    .btn-reject {
      width: 100%;
    }

    .modify-row {
      grid-template-columns: 1fr;
    }

    .send-btn {
      width: 100%;
      height: 58px;
    }
  }
</style>

<div id="overlay">
  <div class="bg-orb bg-orb-1" aria-hidden="true"></div>
  <div class="bg-orb bg-orb-2" aria-hidden="true"></div>

  <main class="app-shell">
    <section class="panel" role="dialog" aria-modal="true" aria-label="Prompt refinement panel">
      <header class="panel-header reveal" style="--delay: 0.02s;">
        <div class="brand">
          <span class="brand-spark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M12 1.4L14.7 9.3L22.6 12L14.7 14.7L12 22.6L9.3 14.7L1.4 12L9.3 9.3L12 1.4Z" fill="url(#brandGradient)"/>
              <defs>
                <linearGradient id="brandGradient" x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse">
                  <stop stop-color="#3963FF"/>
                  <stop offset="1" stop-color="#8D7BFF"/>
                </linearGradient>
              </defs>
            </svg>
          </span>
          <h1>PROMPT</h1>
        </div>

        <div class="header-actions">
          <div class="powered-pill" aria-label="Powered by Gemini">
            <div>
              <span class="powered-label">Powered by</span>
              <strong id="model-badge">Gemini Flash</strong>
            </div>
            <img src="${_imgGemini}" alt="Gemini" class="gemini-logo">
          </div>
          <button id="close-btn" title="Close (Esc)">×</button>
        </div>
      </header>

      <div class="screen is-active" id="initialScreen" aria-label="Initial refinement screen">
        <section class="section-block reveal" style="--delay: 0.08s;">
          <div class="section-title">
            <span class="icon-badge" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M7 3.5H13.7L18 7.8V19.3C18 20 17.4 20.5 16.7 20.5H7C6.3 20.5 5.7 20 5.7 19.3V4.7C5.7 4 6.3 3.5 7 3.5Z" stroke="currentColor" stroke-width="1.7"/>
                <path d="M13.2 3.5V8.3H18" stroke="currentColor" stroke-width="1.7"/>
                <path d="M8.6 12.1H15" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
                <path d="M8.6 15.6H13.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
              </svg>
            </span>
            <h2>Original Text</h2>
          </div>

          <div class="readonly-field">
            <span class="inline-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <rect x="6.2" y="10.4" width="11.6" height="8.8" rx="2.2" stroke="currentColor" stroke-width="1.7"/>
                <path d="M8.8 10.4V8.2C8.8 6.3 10.3 4.8 12.2 4.8C14.1 4.8 15.6 6.3 15.6 8.2V10.4" stroke="currentColor" stroke-width="1.7"/>
              </svg>
            </span>
            <p id="sourcePrompt">This is the original prompt you entered.</p>
          </div>
        </section>

        <section class="section-block reveal" style="--delay: 0.14s;">
          <div class="section-title">
            <span class="icon-badge" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M4.7 16.7L4 20L7.3 19.3L17.4 9.2L14.8 6.6L4.7 16.7Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
                <path d="M13.7 7.7L16.3 10.3" stroke="currentColor" stroke-width="1.7"/>
                <path d="M9.2 20H20" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
              </svg>
            </span>
            <h2>Instructions</h2>
          </div>

          <div id="instructionBox" class="instruction-box">
            <label for="instructionInput" class="sr-only">Instruction text</label>
            <textarea
              id="instructionInput"
              placeholder="Tell the AI how to refine your prompt..."
            ></textarea>

            <div class="chip-row" aria-label="Quick instruction chips">
              <button class="chip" data-instruction="promptify">Promptify</button>
              <button class="chip" data-instruction="image_gen">Image Generation</button>
              <button class="chip" data-instruction="gen_z">GenZ Voice</button>
              <button class="chip" data-instruction="shorten">Shorter</button>
              <button class="chip" data-instruction="elaborate">Elaborate</button>
            </div>
          </div>
        </section>

        <p id="statusLineMain" class="status-line error" aria-live="polite"></p>

        <div class="primary-row reveal" style="--delay: 0.2s;">
          <button id="refineButton" class="btn btn-refine" type="button">
            <span class="btn-spark" aria-hidden="true">
              <img src="${_imgRefine}" alt="" style="width:16px;height:16px;object-fit:contain;">
            </span>
            <span class="btn-text">Refine</span>
          </button>
        </div>
      </div>

      <div class="screen" id="resultScreen" aria-label="Refined output screen" aria-hidden="true">
        <section class="section-block reveal" style="--delay: 0.08s;">
          <div class="section-title">
            <span class="icon-badge" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M7 3.5H13.7L18 7.8V19.3C18 20 17.4 20.5 16.7 20.5H7C6.3 20.5 5.7 20 5.7 19.3V4.7C5.7 4 6.3 3.5 7 3.5Z" stroke="currentColor" stroke-width="1.7"/>
                <path d="M13.2 3.5V8.3H18" stroke="currentColor" stroke-width="1.7"/>
                <path d="M8.6 12.1H15" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
                <path d="M8.6 15.6H13.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
              </svg>
            </span>
            <h2>Original Text</h2>
          </div>

          <div class="readonly-field">
            <span class="inline-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <rect x="6.2" y="10.4" width="11.6" height="8.8" rx="2.2" stroke="currentColor" stroke-width="1.7"/>
                <path d="M8.8 10.4V8.2C8.8 6.3 10.3 4.8 12.2 4.8C14.1 4.8 15.6 6.3 15.6 8.2V10.4" stroke="currentColor" stroke-width="1.7"/>
              </svg>
            </span>
            <p id="resultSourcePrompt">This is the original prompt you entered.</p>
          </div>
        </section>

        <section class="section-block reveal" style="--delay: 0.14s;">
          <div class="section-title">
            <span class="icon-badge" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="12" cy="12" r="7.4" stroke="currentColor" stroke-width="1.7"/>
                <circle cx="12" cy="12" r="2.8" stroke="currentColor" stroke-width="1.7"/>
                <path d="M12 4V2.4M12 21.6V20M20 12H21.6M2.4 12H4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
              </svg>
            </span>
            <h2>Refinement Goal</h2>
          </div>

          <div id="goalDisplay" class="goal-select goal-display" aria-live="polite">
            <span id="selectedGoal">What should the AI do differently?</span>
          </div>
        </section>

        <section class="section-block reveal" style="--delay: 0.19s;">
          <div class="section-title">
            <span class="icon-badge" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M12 1.8L14.5 9.5L22.2 12L14.5 14.5L12 22.2L9.5 14.5L1.8 12L9.5 9.5L12 1.8Z" stroke="currentColor" stroke-width="1.7"/>
              </svg>
            </span>
            <h2>Refined Prompt</h2>
          </div>

          <div class="refined-box">
            <button id="copyButton" class="copy-btn" type="button" aria-label="Copy refined prompt">
              <svg viewBox="0 0 448 512" xmlns="http://www.w3.org/2000/svg"><path d="M384 336H192c-8.8 0-16-7.2-16-16V64c0-8.8 7.2-16 16-16l140.1 0L400 115.9V320c0 8.8-7.2 16-16 16zM192 384h192c35.3 0 64-28.7 64-64V115.9c0-12.7-5.1-24.9-14.1-33.9L366.1 14.1c-9-9-21.2-14.1-33.9-14.1H192c-35.3 0-64 28.7-64 64V320c0 35.3 28.7 64 64 64zM64 128c-35.3 0-64 28.7-64 64V448c0 35.3 28.7 64 64 64H256c35.3 0 64-28.7 64-64V416H272v32c0 8.8-7.2 16-16 16H64c-8.8 0-16-7.2-16-16V192c0-8.8 7.2-16 16-16h32V128H64z"/></svg>
            </button>
            <p id="refinedPromptOutput">Your refined prompt will appear here...</p>
          </div>

          <div class="result-actions">
            <button id="refineAgainButton" class="btn btn-outline" type="button">
              <span class="again-icon" aria-hidden="true">
                <svg viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg"><path d="M142.9 142.9c62.2-62.2 162.7-62.5 225.3-1L327 183c-6.9 6.9-8.9 17.2-5.2 26.2s12.5 14.8 22.2 14.8H463.5c0 0 0 0 0 0H472c13.3 0 24-10.7 24-24V72c0-9.7-5.8-18.5-14.8-22.2s-19.3-1.7-26.2 5.2L413.4 96.6c-87.6-86.5-228.7-86.2-315.8 1C73.2 122 55.6 150.7 44.8 181.4c-5.9 16.7 2.9 34.9 19.5 40.8s34.9-2.9 40.8-19.5c7.7-21.8 20.2-42.3 37.8-59.8zM16 312v7.6 .7V440c0 9.7 5.8 18.5 14.8 22.2s19.3 1.7 26.2-5.2l41.6-41.6c87.6 86.5 228.7 86.2 315.8-1c24.4-24.4 42.1-53.1 52.9-83.7c5.9-16.7-2.9-34.9-19.5-40.8s-34.9 2.9-40.8 19.5c-7.7 21.8-20.2 42.3-37.8 59.8c-62.2 62.2-162.7 62.5-225.3 1L185 329c6.9-6.9 8.9-17.2 5.2-26.2s-12.5-14.8-22.2-14.8H48.4h-.7H40c-13.3 0-24 10.7-24 24z"/></svg>
              </span>
              Refine Again
            </button>

            <div class="result-actions-right">
              <button id="acceptButton" class="btn btn-accept" type="button">Accept</button>
              <button id="rejectButton" class="btn btn-reject" type="button">Reject</button>
            </div>
          </div>
          <p id="statusLineResult" class="status-line error" aria-live="polite"></p>
        </section>

        <section class="section-block reveal" style="--delay: 0.23s;">
          <div class="section-title">
            <span class="icon-badge" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M3.3 8.4H20.7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
                <circle cx="8" cy="8.4" r="2" fill="currentColor"/>
                <path d="M3.3 15.6H20.7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
                <circle cx="16" cy="15.6" r="2" fill="currentColor"/>
              </svg>
            </span>
            <h2>Modify Result <small>(Optional)</small></h2>
          </div>

          <div class="modify-row">
            <label for="modifyInput" class="sr-only">Modify result input</label>
            <input id="modifyInput" type="text" placeholder="Add or adjust specific details...">
            <button id="sendModifyButton" type="button" class="send-btn" aria-label="Apply modification">
              <svg viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg"><path d="M498.1 5.6c10.1 7 15.4 19.1 13.5 31.2l-64 416c-1.5 9.7-7.4 18.2-16 23s-18.9 5.4-28 1.6L284 427.7l-68.5 74.1c-8.9 9.7-22.9 12.9-35.2 8.1S160 493.2 160 480V396.4c0-4 1.5-7.8 4.2-10.7L331.8 202.8c5.8-6.3 5.6-16-.4-22s-15.7-6.4-22-.7L106 360.8 17.7 316.6C7.1 311.3 .3 300.7 0 288.9s5.9-22.8 16.1-28.7l448-256c10.7-6.1 23.9-5.5 34 1.4z"/></svg>
            </button>
          </div>

          <div class="info-note">
            <span class="info-dot" aria-hidden="true">i</span>
            <p>Use this to fine-tune the refined prompt further. Changes are applied instantly.</p>
          </div>
        </section>
      </div>
    </section>
  </main>
</div>`;

// ── Element refs ─────────────────────────────────────────────────────────────
const el = {
  overlay: _panelShadow.getElementById("overlay"),
  modelBadge: _panelShadow.getElementById("model-badge"),
  closeBtn: _panelShadow.getElementById("close-btn"),

  // Initial Screen
  initialScreen: _panelShadow.getElementById("initialScreen"),
  sourcePrompt: _panelShadow.getElementById("sourcePrompt"),
  instruction: _panelShadow.getElementById("instructionInput"),
  instructionBox: _panelShadow.getElementById("instructionBox"),
  modChips: _panelShadow.querySelectorAll(".chip"),
  refineBtn: _panelShadow.getElementById("refineButton"),
  btnText: _panelShadow.querySelector("#refineButton .btn-text"),
  statusMain: _panelShadow.getElementById("statusLineMain"),

  // Result Screen
  resultScreen: _panelShadow.getElementById("resultScreen"),
  resSourcePrompt: _panelShadow.getElementById("resultSourcePrompt"),
  selectedGoal: _panelShadow.getElementById("selectedGoal"),
  refinedText: _panelShadow.getElementById("refinedPromptOutput"),
  copyBtn: _panelShadow.getElementById("copyButton"),
  refineAgainBtn: _panelShadow.getElementById("refineAgainButton"),
  acceptBtn: _panelShadow.getElementById("acceptButton"),
  rejectBtn: _panelShadow.getElementById("rejectButton"),
  statusResult: _panelShadow.getElementById("statusLineResult"),

  // Modify Screen (inside Result)
  modifyInput: _panelShadow.getElementById("modifyInput"),
  sendModifyBtn: _panelShadow.getElementById("sendModifyButton"),
};

// ── State ─────────────────────────────────────────────────────────────────────
let _targetField = null;
let _isOpen = false;
let _isLoading = false;
let _activeModifiers = new Set();
let _lastInstructionText = "";

// ── Open panel ────────────────────────────────────────────────────────────────
function openPanel(fieldEl, originalText) {
  if (_isOpen) return;

  _targetField = fieldEl;
  _isOpen = true;

  const text = originalText || "(empty)";
  el.sourcePrompt.textContent = text;
  el.resSourcePrompt.textContent = text;

  el.instruction.value = "";
  el.statusMain.textContent = "";
  el.statusMain.classList.remove("visible");
  el.statusResult.textContent = "";
  el.statusResult.classList.remove("visible");
  el.refinedText.textContent = "Your refined prompt will appear here...";
  el.modifyInput.value = "";
  el.modelBadge.textContent = "Gemini";
  el.selectedGoal.textContent = "What should the AI do differently?";

  _activeModifiers.clear();
  _lastInstructionText = "";

  el.modChips.forEach(chip => {
    chip.classList.remove("active");
  });

  showScreen("initial");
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

function showScreen(screenName) {
  if (screenName === "initial") {
    el.initialScreen.classList.add("is-active");
    el.initialScreen.setAttribute("aria-hidden", "false");
    el.resultScreen.classList.remove("is-active");
    el.resultScreen.setAttribute("aria-hidden", "true");
  } else {
    el.initialScreen.classList.remove("is-active");
    el.initialScreen.setAttribute("aria-hidden", "true");
    el.resultScreen.classList.add("is-active");
    el.resultScreen.setAttribute("aria-hidden", "false");
  }
}

// ── Close panel ───────────────────────────────────────────────────────────────
function closePanel() {
  if (!_isOpen) return;
  el.overlay.classList.remove("open");
  setTimeout(() => {
    _isOpen = false;
    _targetField = null;
  }, ANIM_MS);
}

// ── Loading state ─────────────────────────────────────────────────────────────
function setLoading(loading) {
  _isLoading = loading;
  if (loading) {
    el.refineBtn.disabled = true;
    el.btnText.innerHTML = "Refining...";
    const spark = el.refineBtn.querySelector('.btn-spark');
    if (spark) spark.innerHTML = '<div class="spinner"></div>';

    el.instruction.disabled = true;
    el.sendModifyBtn.disabled = true;
    el.sendModifyBtn.innerHTML = '<div class="spinner" style="border-width:2px; width:14px; height:14px"></div>';
    el.modifyInput.disabled = true;
    el.refineAgainBtn.disabled = true;
    el.acceptBtn.disabled = true;

    el.modChips.forEach(c => c.style.pointerEvents = "none");
    el.instructionBox.classList.add("is-locked");
  } else {
    el.refineBtn.disabled = false;
    el.btnText.innerHTML = "Refine";
    const spark = el.refineBtn.querySelector('.btn-spark');
    if (spark) spark.innerHTML = `<img src="${_imgRefine}" alt="" style="width:16px;height:16px;object-fit:contain;">`;

    el.sendModifyBtn.disabled = false;
    el.sendModifyBtn.innerHTML = '<svg viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg"><path d="M498.1 5.6c10.1 7 15.4 19.1 13.5 31.2l-64 416c-1.5 9.7-7.4 18.2-16 23s-18.9 5.4-28 1.6L284 427.7l-68.5 74.1c-8.9 9.7-22.9 12.9-35.2 8.1S160 493.2 160 480V396.4c0-4 1.5-7.8 4.2-10.7L331.8 202.8c5.8-6.3 5.6-16-.4-22s-15.7-6.4-22-.7L106 360.8 17.7 316.6C7.1 311.3 .3 300.7 0 288.9s5.9-22.8 16.1-28.7l448-256c10.7-6.1 23.9-5.5 34 1.4z"/></svg>';
    el.modifyInput.disabled = false;
    el.refineAgainBtn.disabled = false;
    el.acceptBtn.disabled = false;

    el.instructionBox.classList.remove("is-locked");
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
function showError(message, isResultScreen = false) {
  const statusEl = isResultScreen ? el.statusResult : el.statusMain;
  statusEl.textContent = "⚠ " + message;
  statusEl.classList.remove("success");
  statusEl.classList.add("error");
  statusEl.classList.add("visible");
}

// ── Trigger refine ────────────────────────────────────────────────────────────
function triggerRefine(isFollowUp = false) {
  if (_isLoading) return;

  const prompt = isFollowUp
    ? el.refinedText.textContent
    : (window.__promptDetector?.getFieldText(_targetField) || el.sourcePrompt.textContent);

  const instruction = isFollowUp
    ? el.modifyInput.value.trim()
    : el.instruction.value.trim();

  // For follow-ups, require actual text in the modify box
  if (isFollowUp && !instruction) {
    showError("Please enter a modification before sending.", true);
    return;
  }

  // For initial refine: need either a typed instruction or an active chip
  if (!isFollowUp && !instruction && _activeModifiers.size === 0) {
    showError("Please enter a refinement instruction or select a preset option.", false);
    return;
  }

  if (!prompt || prompt === "(empty)") {
    showError("The field is empty — nothing to refine.", isFollowUp);
    return;
  }

  el.statusMain.textContent = "";
  el.statusMain.classList.remove("visible");
  el.statusResult.textContent = "";
  el.statusResult.classList.remove("visible");

  if (!isFollowUp) {
    // Record what the user asked for
    if (_activeModifiers.size > 0) {
      const activeChip = Array.from(el.modChips).find(c => c.classList.contains("active"));
      _lastInstructionText = activeChip ? activeChip.textContent : Array.from(_activeModifiers).join(", ");
    } else {
      _lastInstructionText = instruction;
    }
  }

  setLoading(true);

  const formatModifiers = Array.from(_activeModifiers);

  // Send to service worker
  chrome.runtime.sendMessage(
    { type: "REFINE_REQUEST", prompt, instruction, modifiers: formatModifiers },
    (response) => {
      setLoading(false);

      if (!response) {
        showError("No response from PROMPT service. Try reloading the page.", isFollowUp);
        return;
      }

      if (!response.ok) {
        const userMsg = friendlyError(response.code, response.error);
        showError(userMsg, isFollowUp);
        return;
      }

      // Success
      el.refinedText.textContent = response.refined;
      if (response.model) el.modelBadge.textContent = response.model;

      // Update goal display
      el.selectedGoal.textContent = isFollowUp ? instruction : _lastInstructionText;
      el.selectedGoal.parentElement.classList.add("is-picked");

      showScreen("result");
      el.sendModifyBtn.disabled = true; // disabled until user types something

      if (isFollowUp) {
        el.modifyInput.value = "";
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
    NOT_CONFIGURED: "PROMPT is not configured. Click the extension icon → Settings.",
    UNAUTHORIZED: "Backend token is incorrect. Check your PROMPT settings.",
    RATE_LIMITED: "Too many requests — please wait a moment and try again.",
    PROVIDER_TIMEOUT: "The AI took too long to respond. Please try again.",
    PROVIDER_ERROR: "The AI couldn't process this text. Try rephrasing your instruction.",
    NETWORK_ERROR: "Cannot reach the PROMPT backend. Check that it is running.",
    EMPTY_PROMPT: "The field is empty — nothing to refine.",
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
  if (e.target === el.overlay || e.target.classList.contains("app-shell")) {
    closePanel();
  }
});

// Refine button
el.refineBtn.addEventListener("click", () => triggerRefine(false));
el.sendModifyBtn.addEventListener("click", () => triggerRefine(true));
el.refineAgainBtn.addEventListener("click", () => {
  showScreen("initial");
  if (!el.instruction.disabled) {
    el.instruction.focus();
  }
});

// Modifier chips
el.modChips.forEach(chip => {
  chip.addEventListener("click", () => {
    if (chip.style.pointerEvents === "none") return;

    const id = chip.dataset.instruction;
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

// Enter in follow up input → refine
el.modifyInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    triggerRefine(true);
  }
});

// Disable send button when modify input is empty (prevents blank submissions)
el.modifyInput.addEventListener("input", () => {
  el.sendModifyBtn.disabled = el.modifyInput.value.trim().length === 0;
});

// Escape → close
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && _isOpen) closePanel();
});

// Copy button
el.copyBtn.addEventListener("click", () => {
  navigator.clipboard.writeText(el.refinedText.textContent).then(() => {
    el.statusResult.textContent = "Copied to clipboard!";
    el.statusResult.classList.remove("error");
    el.statusResult.classList.add("success");
    el.statusResult.classList.add("visible");
    setTimeout(() => {
      if (el.statusResult.textContent === "Copied to clipboard!") {
        el.statusResult.textContent = "";
        el.statusResult.classList.remove("visible");
      }
    }, 2000);
  });
});

// Accept / Reject
el.acceptBtn.addEventListener("click", acceptRefined);
el.rejectBtn.addEventListener("click", () => {
  // Go back to instruction input rather than closing entirely
  showScreen("initial");
  el.statusResult.textContent = "";
  el.statusResult.classList.remove("visible");
  if (!el.instruction.disabled) {
    el.instruction.focus();
  }
});