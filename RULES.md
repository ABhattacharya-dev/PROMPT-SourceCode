# PROMPT — Project Rules & Conventions

> **This file is the single source of truth for all coding decisions in this project.**
> The AI assistant MUST read this file at the start of every session and follow every rule here without exception.

---

## 0. The Golden Rule

**ALWAYS ask for clarification before making any assumption.**
If you are not 100% sure about intent, scope, naming, or behavior — STOP and ask.
Never guess. Never hallucinate a detail. Never assume silence = approval.

---

## 1. Project Identity

| Field        | Value                                                                 |
|--------------|-----------------------------------------------------------------------|
| Product      | PROMPT                                                                |
| Type         | Browser Extension (Chrome + Edge) + Flask Backend                     |
| LLM (v1)    | Google Gemini                                                         |
| Backend Port | 8000 (local dev), 8080 (via Nginx reverse proxy)                      |
| Status       | Phase 1 — Backend Secure Core (in progress)                          |

---

## 2. Folder Structure (Canonical)

```
Prompt/                         ← project root
├── RULES.md                    ← THIS FILE — read first every session
├── IMPLEMENTATION_PLAN.md      ← phase plan — check before any phase work
├── Workflow.md                 ← product workflow reference
├── README.md                   ← quick-start for humans
├── backend/                    ← Flask API
│   ├── .env                    ← secrets (never commit, never expose)
│   ├── .env.example            ← safe template with no real values
│   ├── app/                    ← Flask application package
│   │   ├── __init__.py         ← app factory
│   │   ├── config.py           ← config loader (env → typed config)
│   │   ├── routes/             ← blueprint-per-feature
│   │   │   ├── refine.py       ← POST /api/v1/refine
│   │   │   └── health.py       ← GET /api/v1/health/live & /ready
│   │   ├── providers/          ← LLM provider abstraction
│   │   │   ├── base.py         ← LLMProvider ABC
│   │   │   └── gemini.py       ← Gemini implementation
│   │   ├── middleware/         ← security, rate limiting, validation
│   │   │   ├── auth.py         ← shared token verification
│   │   │   ├── cors.py         ← CORS allowlist enforcement
│   │   │   └── limiter.py      ← per-IP rate limiting
│   │   └── analytics/          ← usage event capture
│   │       └── events.py
│   ├── tests/                  ← pytest test suite
│   ├── Dockerfile
│   ├── docker-compose.yml
│   ├── nginx.conf
│   └── requirements.txt
└── extension/                  ← Chrome + Edge Manifest V3 extension
    ├── manifest.json
    ├── background/
    │   └── worker.js           ← service worker, backend requests
    ├── content/
    │   ├── detector.js         ← editable field detection
    │   ├── toggle.js           ← floating toggle button
    │   └── panel.js            ← refinement panel + preview
    ├── options/
    │   ├── options.html
    │   └── options.js          ← backend URL + token config
    └── icons/
```

> **Rule:** Never put source files outside these folders.
> **Rule:** Never put secrets in `extension/` — extension code is always visible to end users.

---

## 3. Phase Execution Rules

- **One phase at a time.** Never start Phase N+1 until Phase N exit criteria are met.
- Always re-read `IMPLEMENTATION_PLAN.md` before starting any phase.
- After each phase, confirm with the user before moving on.
- Phases: 0 (Done) → 1 (Backend Core) → 2 (Extension UX) → 3 (Admin) → 4 (AWS) → 5 (V2 Auth)

---

## 4. Backend Coding Conventions

### Language & Framework
- Python 3.11+.
- Flask with the **app factory pattern** (`create_app()`).
- Use **Blueprints** — one blueprint per feature area.
- Use **type hints** everywhere.

### Config
- All config loaded from environment variables via `config.py`.
- Never hardcode any value that changes between environments.
- Use `python-dotenv` to load `backend/.env` in local dev only.
- Production secrets come from AWS Secrets Manager (Phase 4).

### Security (non-negotiable)
- Gemini API key: **backend only**, never in extension, never in logs.
- Every backend route MUST verify the `X-Prompt-Token` header against `PROMPT_BACKEND_TOKEN`.
- CORS: strict allowlist from `CORS_ALLOWLIST` env var — no wildcards.
- All inputs validated and capped at `MAX_INPUT_CHARS`.
- Rate limiting on every public endpoint.
- No stack traces in API error responses (log server-side, return generic message).

### LLM Abstraction
- All LLM calls MUST go through the `LLMProvider` ABC in `app/providers/base.py`.
- Never call Gemini SDK directly from a route — always via the provider layer.

### Error Handling
- Use structured error responses: `{"error": "<message>", "code": "<code>"}`.
- Log all errors server-side with context (no sensitive data in logs).
- HTTP 400 = bad input, 401 = auth failure, 429 = rate limit, 500 = server error.

### Testing
- Use `pytest`.
- Every route must have at least a smoke test.
- Tests live in `backend/tests/`.

---

## 5. Extension Coding Conventions

- **Manifest V3** — no Manifest V2 patterns.
- Use `chrome.storage.sync` for user settings (backend URL, token).
- Background logic in service worker (`background/worker.js`) only.
- Never store the backend token in any place visible to page scripts (no `window`, no DOM).
- All backend calls made from the service worker — not from content scripts directly.

---

## 6. Git & File Rules

- **Never commit `backend/.env`** — it must be in `.gitignore`.
- **Always commit `backend/.env.example`** — with placeholder values only.
- Keep `RULES.md`, `IMPLEMENTATION_PLAN.md`, `Workflow.md`, `README.md` up to date as the project evolves.

---

## 7. Response & Collaboration Rules (AI Assistant)

1. **Ask before assuming** — if anything is ambiguous, ask first.
2. **Step by step** — complete one step fully before proposing the next.
3. **No big-bang changes** — never modify more than one logical unit at a time without explicit user approval.
4. **Confirm phase transitions** — always confirm with the user before starting a new phase.
5. **Show what you plan to do before doing it** — for any non-trivial action, state the plan and wait for a thumbs up.
6. **Never hallucinate** — if you don't know something (a library API, a config option, a file path), say so and look it up or ask.
7. **Keep secrets secret** — never print real API keys or tokens in responses even if they appear in files.

---

## 8. Environment Variable Reference

| Variable              | Location        | Purpose                                      |
|-----------------------|-----------------|----------------------------------------------|
| `FLASK_ENV`           | backend/.env    | `development` or `production`                |
| `HOST`                | backend/.env    | Flask bind host                              |
| `PORT`                | backend/.env    | Flask bind port (default 8000)               |
| `LLM_PROVIDER`        | backend/.env    | `gemini` (v1 only)                           |
| `LLM_MODEL`           | backend/.env    | Model name string                            |
| `GEMINI_API_KEY`      | backend/.env    | **Secret** — never expose                    |
| `PROMPT_BACKEND_TOKEN`| backend/.env    | Shared token — extension → backend auth      |
| `CORS_ALLOWLIST`      | backend/.env    | Comma-separated extension origin IDs         |
| `MAX_INPUT_CHARS`     | backend/.env    | Input cap (default 6000)                     |
| `REQUEST_TIMEOUT_SEC` | backend/.env    | Backend request timeout                      |
| `RATE_LIMIT_PER_MINUTE`| backend/.env   | Rate limit string (e.g. `60/minute`)         |
| `REDIS_URL`           | backend/.env    | Redis connection (optional for local dev)    |
