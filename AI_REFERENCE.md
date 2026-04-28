# PROMPT — Complete AI Reference Document

> **Purpose:** This document is written specifically for an AI assistant picking up this project in any future session.
> Read this file **before touching any code**. It contains everything you need to understand
> the full system — what every file does, how data flows, what the security model is,
> what has already been built, and what comes next.
>
> **Also read:** `RULES.md` (coding conventions), `IMPLEMENTATION_PLAN.md` (phase status).

---

## 1. What This Project Is

**PROMPT** is a Chrome/Edge browser extension that adds an AI-powered "Refine" button to any editable text field on any website. When the user clicks it, their text is sent to a Flask backend, refined by a Gemini LLM, and the result is shown in a polished overlay panel — where the user can accept it (text gets written back into the field) or discard it.

**Stack:**
- **Frontend:** Chrome/Edge Extension (Manifest V3, vanilla JS, Shadow DOM)
- **Backend:** Python 3.11 + Flask, deployed in Docker on AWS EC2
- **LLM:** Google Gemini (via `google-generativeai` SDK)
- **Infra:** Nginx (reverse proxy) + Redis (rate limiting) + Gunicorn (WSGI)

**Current Version:** `0.1.0` — Production hardened, Phase 1 complete.

---

## 2. Repository Layout — Every File Explained

```
Prompt/
├── AI_REFERENCE.md          ← THIS FILE
├── RULES.md                 ← Coding rules — read every session
├── IMPLEMENTATION_PLAN.md   ← Phase plan and exit criteria
├── Workflow.md              ← Product workflow description
├── README.md                ← Human quick-start
├── .gitignore               ← Excludes backend/.env, .pyc, node_modules, etc.
│
├── backend/                 ← Flask API (Python)
│   ├── .env                 ← SECRETS — never commit, never print
│   ├── .env.example         ← Safe template — always keep updated
│   ├── Dockerfile           ← Multi-stage build, non-root user
│   ├── docker-compose.yml   ← backend + nginx + redis services
│   ├── nginx.conf           ← Reverse proxy, rate limiting, security headers
│   ├── requirements.txt     ← Pinned Python dependencies
│   │
│   ├── app/
│   │   ├── __init__.py      ← App factory: create_app()
│   │   ├── config.py        ← All env vars → typed Config dataclass
│   │   │
│   │   ├── routes/
│   │   │   ├── health.py    ← GET /api/v1/health/live & /ready
│   │   │   ├── refine.py    ← POST /api/v1/refine  (main endpoint)
│   │   │   └── model.py     ← GET/POST /api/v1/model  (model switching)
│   │   │
│   │   ├── providers/
│   │   │   ├── base.py      ← LLMProvider ABC + LLMProviderError + get_provider()
│   │   │   └── gemini.py    ← GeminiProvider (implements LLMProvider)
│   │   │
│   │   ├── middleware/
│   │   │   └── auth.py      ← @require_token decorator (hmac.compare_digest)
│   │   │
│   │   └── analytics/
│   │       └── events.py    ← log_refine_event() — structured log per call
│   │
│   └── tests/               ← pytest test suite (smoke tests per route)
│
└── extension/               ← Chrome/Edge extension (JS)
    ├── manifest.json        ← MV3 manifest — permissions, scripts, icons
    ├── config.js            ← Hardcoded DEFAULT_BACKEND_URL & TOKEN
    │
    ├── background/
    │   └── worker.js        ← Service worker: all HTTP calls, token handling
    │
    ├── content/
    │   ├── detector.js      ← Watches DOM for editable field focus/blur
    │   ├── toggle.js        ← Floating "Refine" button (Shadow DOM)
    │   └── panel.js         ← Bottom-sheet UI panel (Shadow DOM, ~1400 lines)
    │
    ├── images/              ← UI assets (gemini.png, refine.png)
    └── icons/               ← Extension icons (16, 32, 48, 128 px)
```

---

## 3. How The System Works — Full Data Flow

### Step 1 — Field Detection (`detector.js`)
- Listens to `focusin` / `focusout` events on the document (capture phase).
- Uses `composedPath()` to pierce Shadow DOM (needed for web components like Gemini's input).
- `isEditableField()` detects: `<textarea>`, `<input type="text|email|...">`, `contenteditable`, `role="textbox"`.
- `findEditableAncestor()` walks up 8 DOM levels — handles rich editors where focus lands on an inner `<p>` inside a `contenteditable` parent (Gemini, ChatGPT, Notion).
- Fires `prompt:field-active` / `prompt:field-inactive` custom events.
- Exposes `window.__promptDetector` API: `{ getFieldText, setFieldText, getActiveField }`.

### Step 2 — Toggle Button Appears (`toggle.js`)
- Listens for `prompt:field-active`.
- Positions a floating pill button (`"Refine"`) near the top-right corner of the focused field.
- Uses Shadow DOM with `mode: "closed"` — completely isolated from page styles.
- On click, reads current field text via `window.__promptDetector.getFieldText()` and fires `prompt:open-panel`.

### Step 3 — Panel Opens (`panel.js`)
- Listens for `prompt:open-panel`.
- Injects a full-screen blurred overlay + a bottom-anchored slide-up panel (Shadow DOM).
- The panel has two views:
  - **Refine view** — shows the original prompt, a text input for custom instruction, and 5 preset modifier chips: `Promptify`, `Image Gen`, `Gen Z`, `Shorten`, `Elaborate`.
  - **Result view** — shows the refined text, Accept/Modify/Retry buttons.
- Modifier presets and custom instruction are **mutually exclusive** — selecting a preset disables the instruction input, and typing an instruction de-selects all presets.
- On submit, sends `{ type: "REFINE_REQUEST", prompt, instruction, modifiers }` to the service worker via `chrome.runtime.sendMessage`.

### Step 4 — Service Worker Handles Request (`worker.js`)
- Receives the `REFINE_REQUEST` message.
- Validates that `prompt` is non-empty and either `instruction` or `modifiers` is present.
- Reads `PROMPT_CONFIG.DEFAULT_BACKEND_URL` and `DEFAULT_BACKEND_TOKEN` from `config.js`.
- Builds the `Origin` header as `chrome-extension://<chrome.runtime.id>`.
- Calls the backend via `fetch()` with:
  - `Content-Type: application/json`
  - `X-Prompt-Token: <token>`
  - `Origin: chrome-extension://<id>`
- On 429/500/504: retries up to 2 times with 500ms/1000ms exponential backoff.
- Returns `{ ok: true, refined, model }` or `{ ok: false, error, code }` back to panel.

### Step 5 — Backend Processes Request

```
Request → Nginx → Gunicorn → Flask → @require_token → refine() → GeminiProvider → Gemini API
```

1. **Nginx** applies rate limit (`5r/m`, burst 3), checks body size (≤32k), proxies to Gunicorn on port 8000.
2. **`before_request` hook** (`__init__.py`) enforces CORS origin — rejects if `Origin` not in `CORS_ALLOWLIST`.
3. **`@require_token`** (`auth.py`) verifies `X-Prompt-Token` via `hmac.compare_digest` — constant-time to prevent timing attacks.
4. **`refine()`** (`routes/refine.py`) validates JSON body, enforces `MAX_INPUT_CHARS` cap, then calls the shared provider.
5. **`GeminiProvider.refine()`** (`providers/gemini.py`) builds the instruction block from presets + custom instruction, calls Gemini SDK in a thread with a timeout wrapper, validates the response.
6. Response: `{ "refined": "<text>", "model": "<model-id>" }` → 200 OK.

### Step 6 — Result Displayed & Accepted
- Panel shows the `refined` text in the result view.
- User clicks **Accept** → `window.__promptDetector.setFieldText(activeField, refined)` writes text back into the original field using `execCommand("insertText")` or direct value + event dispatch fallback.
- User clicks **Modify** → goes back to refine view with refined text as new prompt.
- User clicks **Retry** → re-sends the same request.

---

## 4. Backend API Reference

### `POST /api/v1/refine`
**Auth:** `X-Prompt-Token` required.

**Request body:**
```json
{
  "prompt":      "The text to refine",
  "instruction": "Make it more formal",
  "modifiers":   ["shorten"]
}
```
- `instruction` OR `modifiers` must be present (not both required).
- `prompt` max: `MAX_INPUT_CHARS` (default 6000 chars).
- `instruction` max: 500 chars.

**Response 200:**
```json
{ "refined": "The refined text", "model": "gemini-3-flash-preview" }
```

**Error codes:**
| HTTP | Code | Meaning |
|------|------|---------|
| 400 | `MISSING_PROMPT` | prompt empty |
| 400 | `MISSING_INSTRUCTION` | no instruction and no modifiers |
| 400 | `PROMPT_TOO_LONG` | exceeds MAX_INPUT_CHARS |
| 400 | `INSTRUCTION_TOO_LONG` | exceeds 500 chars |
| 401 | `UNAUTHORIZED` | bad/missing token |
| 429 | `RATE_LIMITED` | rate limit hit |
| 502 | `PROVIDER_ERROR` | Gemini SDK error |
| 504 | `PROVIDER_TIMEOUT` | Gemini timed out |

---

### `GET /api/v1/model`
**Auth:** `X-Prompt-Token` required.

Returns current active model and full list of available models.
```json
{
  "active_model": "gemini-3-flash-preview",
  "available_models": ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-3-flash-preview", "gemini-3.1-flash-lite-preview"]
}
```

---

### `POST /api/v1/model`
**Auth:** `X-Prompt-Token` + `X-Prompt-Admin-Token` both required.

Switches the active model at runtime — **no server restart needed**.
```json
// Request
{ "model": "gemini-2.5-flash" }

// Response 200
{ "active_model": "gemini-2.5-flash", "previous_model": "gemini-3-flash-preview" }
```

**How to call from curl:**
```bash
curl -X POST http://15.206.153.254:8080/api/v1/model \
  -H "Content-Type: application/json" \
  -H "X-Prompt-Token: <PROMPT_BACKEND_TOKEN>" \
  -H "X-Prompt-Admin-Token: <PROMPT_ADMIN_TOKEN>" \
  -d '{"model": "gemini-2.5-flash"}'
```

---

### `GET /api/v1/health/live`
No auth. Always returns `{"status": "ok"}` if the process is alive.

### `GET /api/v1/health/ready`
No auth. Returns 200 `{"status": "ok"}` or 503 `{"status": "degraded"}` — checks Redis ping.

---

## 5. Environment Variables — Complete Reference

| Variable | Required | Default | Notes |
|----------|----------|---------|-------|
| `FLASK_ENV` | No | `production` | `development` unlocks origin-less requests |
| `HOST` | No | `0.0.0.0` | Flask bind host |
| `PORT` | No | `8000` | Internal port (Nginx proxies to this) |
| `LLM_PROVIDER` | No | `gemini` | Only `gemini` supported in v1 |
| `LLM_MODEL` | No | `gemini-3-flash-preview` | Must be in `AVAILABLE_MODELS` list |
| `GEMINI_API_KEY` | **Yes** | — | Google AI API key. Never log. |
| `PROMPT_BACKEND_TOKEN` | **Yes** | — | Extension auth token. Never log. |
| `PROMPT_ADMIN_TOKEN` | No | Falls back to `PROMPT_BACKEND_TOKEN` | For `POST /api/v1/model` |
| `CORS_ALLOWLIST` | **Yes** | — | Comma-separated `chrome-extension://` origins |
| `MAX_INPUT_CHARS` | No | `6000` | Prompt size cap |
| `REQUEST_TIMEOUT_SEC` | No | `20` | Gemini call timeout |
| `RATE_LIMIT_PER_MINUTE` | No | `5/minute` | Per-IP Flask rate limit |
| `REDIS_URL` | No (required in Docker) | `""` | Redis for rate limiting. Falls back to in-memory. |

---

## 6. Security Architecture

### Token Model
- **`PROMPT_BACKEND_TOKEN`** — every extension request sends this in `X-Prompt-Token`. Compared with `hmac.compare_digest` (constant-time, prevents timing attacks). This is a shared secret embedded in `config.js`.
- **`PROMPT_ADMIN_TOKEN`** — only needed for `POST /api/v1/model`. Send in `X-Prompt-Admin-Token`. Defaults to `PROMPT_BACKEND_TOKEN` if not separately configured.
- **`GEMINI_API_KEY`** — lives only on the backend server. Never sent to the extension.

### CORS Enforcement
Two layers:
1. **`before_request` hook** (`__init__.py`) — checks `Origin` header against `cfg.cors_allowlist`. Rejects with 403 if not listed. In production, no-Origin requests are also rejected.
2. **`after_request` hook** — adds `Access-Control-Allow-Origin`, `Allow-Methods`, `Allow-Headers` only for allowed origins. `Vary: Origin` prevents caching attacks.

### Nginx Security Headers
Every response gets:
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `X-XSS-Protection: 1; mode=block`
- `Referrer-Policy: no-referrer`
- `Content-Security-Policy: default-src 'none'`
- `Cache-Control: no-store`
- `server_tokens off` (hides Nginx version)

### Rate Limiting
- **Nginx level:** `5r/m` per IP (burst 3) for `/api/` — drops early before hitting Python.
- **Nginx model zone:** `2r/m` per IP (burst 2) for `/api/v1/model` — stricter.
- **Flask level:** `5/minute` per IP via `flask-limiter` backed by Redis.
- **Redis:** `maxmemory 64mb`, `maxmemory-policy allkeys-lru` — rate limiter never OOMs silently.

### Thread Safety
- One `GeminiProvider` instance is created at app startup and stored in `app.config["PROMPT_PROVIDER"]`.
- `switch_model()` holds a `threading.Lock` while rebuilding `self._model`.
- `refine()` snapshots `self._model` under the same lock before calling `generate_content()`.
- This prevents a concurrent model switch from corrupting an in-flight call.

### Extension Security Boundaries
- `config.js` is the only file with the backend token — extension files are always visible to users who inspect the `.crx`, so this is a known shared-secret model. Mitigate by using a strong token and rotating it if compromised.
- Content scripts (`detector.js`, `toggle.js`, `panel.js`) **never see the token** — they send a message to the service worker which holds the token and makes the actual HTTP call.
- `host_permissions` in manifest is scoped to just `http://15.206.153.254:8080/*` — not `<all_urls>`.

---

## 7. Key Design Decisions & Why

| Decision | Reason |
|----------|--------|
| Shadow DOM for toggle + panel | Prevents page CSS from breaking the extension UI on any site |
| `mode: "closed"` Shadow DOM | Page scripts cannot access extension DOM via `element.shadowRoot` |
| `hmac.compare_digest` for token check | Prevents timing attacks where response time reveals token length matches |
| Shared provider singleton in `app.config` | Makes `switch_model()` actually affect future calls — if each route created a new provider, model switches would be ignored |
| Threading lock + snapshot in `refine()` | Race-free model switching with concurrent refine calls |
| Nginx drops requests before Flask | Saves Python worker cycles on burst/flood attacks |
| Redis-backed rate limiting | Shared state across Gunicorn workers — in-memory rate limits per-worker are bypassable |
| `--max-requests 1000` Gunicorn | Recycles workers to prevent memory leak from Python GC fragmentation |
| `execCommand("insertText")` to write text back | Only method that triggers framework reactivity (React, Vue, Angular) — direct `element.value =` bypasses their virtual DOM |
| `findEditableAncestor()` walking up 8 levels | Gemini's rich text editor has `contenteditable` on a parent div, not the element that receives focus |
| `composedPath()` for focus events | Pierces Shadow DOM roots in web components — required for Gemini input |

---

## 8. The Gemini Provider In Detail

**File:** `backend/app/providers/gemini.py`

### System Prompt
The model receives a strict system prompt:
- Return ONLY the refined text, no commentary, no preamble, no code fences.
- Apply the instruction literally.
- Preserve meaning unless told otherwise.

### Preset Modifiers (PRESETS dict inside `refine()`)
| Key | What it does |
|-----|-------------|
| `promptify` | Transforms input into a structured Gemini-optimized prompt with Role/Task/Constraints/Output Format sections |
| `image_gen` | Creates a detailed image generation prompt compatible with Midjourney/DALL-E/Gemini |
| `gen_z` | Translates text into authentic Gen Z internet slang |
| `shorten` | Surgically condenses text to minimum length without losing meaning |
| `elaborate` | Expands brief input into comprehensive, richly articulated content |

Multiple presets can be combined. If presets AND a custom instruction are both present, both are applied (presets first, then custom instruction below them).

### Timeout Wrapper
The Gemini SDK has no reliable per-call timeout API. The solution:
- Run `generate_content()` in a `ThreadPoolExecutor(max_workers=1)`.
- Call `future.result(timeout=timeout_sec)` — this raises `TimeoutError` if the SDK doesn't return in time.
- Maps to `LLMTimeoutError` → HTTP 504.

### Model Configuration
- `temperature: 0.4` — low enough for consistent, predictable refinements; not so low it becomes robotic.
- `max_output_tokens: 2048` — generous for elaboration presets.
- Safety settings: `BLOCK_ONLY_HIGH` on all categories — avoids over-blocking legitimate refinement tasks.

---

## 9. Extension Panel Architecture (`panel.js`)

The panel is the largest file (~1400 lines). It:

1. **Creates a Shadow DOM host** appended to `document.body` with a full-screen fixed overlay.
2. **Has two internal views:**
   - `#view-refine` — input view with prompt display, instruction textarea, modifier chips, Send button.
   - `#view-result` — result view with refined text display, Accept/Modify/Retry buttons.
3. **State machine:**
   - `showRefineView()` — shows the input view.
   - `showLoading()` — shows spinner, disables button.
   - `showResultView(refined, model)` — shows result with model badge.
   - `showError(msg)` — inline error in the refine view.
4. **Modifier chip logic:** Selecting a chip disables the textarea (mutually exclusive). Typing in the textarea deselects all chips.
5. **Send guard:** The send button is disabled when the textarea is empty AND no chip is selected — prevents blank submissions.
6. **Accept flow:** calls `window.__promptDetector.setFieldText(activeField, refinedText)`.
7. **Image assets:** `gemini.png` and `refine.png` loaded via `chrome.runtime.getURL("images/...")` — registered in `web_accessible_resources` in `manifest.json`.

---

## 10. Infrastructure Layout

```
Internet
   │
   ▼
EC2 Instance (AWS, Mumbai region)
   │  port 8080
   ▼
[Nginx:80]  ← handles TLS termination (TODO: add ALB + ACM cert)
   │ proxy_pass → backend:8000
   ▼
[Gunicorn:8000]  ← 2 workers, max-requests 1000
   │
   ▼
[Flask app]  ← create_app() factory
   │
   ├── [Redis:6379]  ← rate limiting store (internal Docker network)
   │
   └── [Gemini API]  ← outbound HTTPS call
```

**Docker Compose services:**
- `backend` — Flask/Gunicorn. Port 8000 internal only (`expose`, not `ports`).
- `redis` — Redis 7.2 Alpine. Internal only. 64mb maxmemory, LRU eviction.
- `nginx` — Nginx 1.27 Alpine. Port `8080:80` public.
- All three on the `internal` bridge network. Redis and backend never reachable from outside.

---

## 11. Available Models

Defined in `backend/app/config.py` as `AVAILABLE_MODELS`:

| Model ID | Notes |
|----------|-------|
| `gemini-2.5-flash` | Most capable, higher latency |
| `gemini-2.0-flash` | Balanced performance |
| `gemini-3-flash-preview` | **Current default** — fastest, good quality |
| `gemini-3.1-flash-lite-preview` | Lightest, lowest cost |

**To add a new model:** Add its ID to `AVAILABLE_MODELS` in `config.py`. Nothing else changes.
**To switch model at runtime:** `POST /api/v1/model` with `X-Prompt-Admin-Token`.
**To change default permanently:** Set `LLM_MODEL=<id>` in `.env`.

---

## 12. Known Limitations & Open Work

### Remaining Infrastructure Gap
- **No HTTPS.** Token travels in plaintext over HTTP. Fix: Add AWS ALB in front of EC2 with ACM certificate. ALB terminates TLS and proxies to Nginx on port 8080.

### Not Yet Implemented (Phase 2+)
- **Options page** — `extension/options/` exists in RULES.md plan but not yet built. Would allow users to configure their own backend URL/token.
- **Admin dashboard** — Phase 3. PostgreSQL analytics DB, event tracking, refine counts per model.
- **Per-user auth** — Phase 5. OAuth flow with short-lived tokens instead of shared secret.
- **AWS Secrets Manager** — Phase 4. Replace `.env` secrets with managed secrets.
- **Edge browser** — manifest supports it but not tested.

### Edge Cases to Watch
- **Gemini input on gemini.google.com:** Uses a complex web component. The `findEditableAncestor` + `role="textbox"` logic handles it, but Google may change their DOM at any time.
- **React/Angular inputs:** `setFieldText` uses `execCommand("insertText")` which correctly triggers framework input handlers. Direct `.value =` would not.
- **Concurrent model switches:** Thread-safe via lock + snapshot pattern. However, in-flight calls will complete with the **old** model; only subsequent calls see the new model.

---

## 13. How To Deploy / Redeploy

```bash
# SSH into EC2
ssh -i <key.pem> ubuntu@15.206.153.254

# Pull latest code
cd /path/to/Prompt/backend
git pull

# Rebuild and restart
docker compose down
docker compose up -d --build

# Check logs
docker compose logs -f backend
docker compose logs -f nginx
```

**After changing `.env`:**
```bash
docker compose down && docker compose up -d
# No --build needed unless code changed
```

**Health check:**
```bash
curl http://15.206.153.254:8080/api/v1/health/live
curl http://15.206.153.254:8080/api/v1/health/ready
```

---

## 14. How To Load The Extension

1. Open Chrome → `chrome://extensions`
2. Enable **Developer Mode** (top right)
3. Click **Load unpacked** → select `Prompt/extension/` folder
4. Note the extension ID — add `chrome-extension://<id>` to `CORS_ALLOWLIST` in `backend/.env`
5. Restart the backend: `docker compose up -d`

**After any code change to the extension:** Go to `chrome://extensions` and click the refresh icon on the PROMPT card.

---

## 15. File-by-File Quick Reference Card

| File | Purpose | Change when... |
|------|---------|----------------|
| `config.py` | Env → typed Config dataclass | Adding a new env var or model |
| `__init__.py` | App factory, CORS hooks, blueprint registration | Adding a new blueprint or lifecycle hook |
| `middleware/auth.py` | `@require_token` decorator | Changing auth mechanism |
| `routes/refine.py` | Main refine endpoint | Changing request/response schema |
| `routes/model.py` | Model query/switch endpoints | Changing model switching logic |
| `routes/health.py` | Health probes | Adding new dependency checks |
| `providers/base.py` | LLMProvider ABC + factory | Adding a new LLM provider |
| `providers/gemini.py` | Gemini implementation + presets | Adding presets, changing system prompt, model config |
| `analytics/events.py` | Structured event logging | Adding new event types |
| `Dockerfile` | Container build | Changing Python version or deps |
| `docker-compose.yml` | Service orchestration | Adding services or changing infra |
| `nginx.conf` | Proxy, rate limits, security headers | Changing rate limits, adding routes, enabling HTTPS |
| `extension/config.js` | Backend URL + token (hardcoded) | Changing the backend address or rotating token |
| `extension/manifest.json` | Extension metadata, permissions | Adding permissions, changing host |
| `background/worker.js` | All HTTP calls + message router | Changing API call logic or adding new message types |
| `content/detector.js` | Field focus detection + text read/write | Supporting new editor types |
| `content/toggle.js` | Floating Refine button | Changing button appearance/position |
| `content/panel.js` | Full UI panel + all views | Any UI change |

---

## 16. Rules Reminder For AI

1. **Read `RULES.md` first** every session — it overrides any assumption.
2. **Never call Gemini SDK directly from a route** — always via `LLMProvider`.
3. **Never put secrets in the extension** — only `config.js` and only the backend token (never the Gemini key).
4. **Never expose stack traces in API responses** — log server-side, return generic JSON error.
5. **Always validate both `X-Prompt-Token` and `X-Prompt-Admin-Token` with `hmac.compare_digest`** — never `==`.
6. **Always update `AVAILABLE_MODELS`** when adding a new model — it's the single source of truth for validation.
7. **The shared provider singleton** lives in `app.config["PROMPT_PROVIDER"]` — always use it in routes, never call `get_provider()` per-request.
8. **`admin_token`** must always be masked in `__repr__`, logs, and any diagnostic output.
9. **After changing `nginx.conf`:** rebuild the nginx container, not just reload.
10. **After changing `.env`:** `docker compose down && docker compose up -d` (not `--build` unless code changed).
