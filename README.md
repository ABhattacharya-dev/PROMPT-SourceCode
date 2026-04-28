<div align="center">

# ✨ PROMPT

**AI-powered prompt refinement, directly inside any text field.**

![Version](https://img.shields.io/badge/version-0.1.0-6366f1?style=flat-square)
![Manifest](https://img.shields.io/badge/Manifest-V3-4f46e5?style=flat-square&logo=googlechrome&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.11-3b82f6?style=flat-square&logo=python&logoColor=white)
![Flask](https://img.shields.io/badge/Flask-3.0-22c55e?style=flat-square&logo=flask&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini-Flash-8b5cf6?style=flat-square&logo=google&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-0ea5e9?style=flat-square&logo=docker&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-f59e0b?style=flat-square)

<br/>

> Focus any text field → click **Refine** → get AI-polished text injected back instantly.  
> Works on ChatGPT, Gemini, Gmail, Notion, LinkedIn — anywhere you type.

<br/>

</div>

---

## 🎯 What Is PROMPT?

PROMPT is a **Chrome/Edge browser extension** that adds a floating "Refine" button to any editable text field on any website. Click it, choose how you want your text transformed, and the result is written back into the field automatically — compatible with React, Vue, Angular, and rich-text editors.

The extension connects to a **self-hosted Flask backend** powered by **Google Gemini Flash** — your API key never leaves your server.

---

## ✦ Features

| Feature | Details |
|---------|---------|
| 🌐 **Works everywhere** | `<input>`, `<textarea>`, `contenteditable`, `role="textbox"` — including Gemini, ChatGPT, Notion |
| ⚡ **5 one-click presets** | Promptify, Image Gen, Gen Z, Shorten, Elaborate |
| ✏️ **Custom instructions** | Type any refinement instruction you want |
| 🔄 **Accept / Modify / Retry** | Full control over the result before it touches your field |
| 🔀 **Hot model switching** | Swap Gemini models at runtime with a single API call — no restart |
| 🔒 **Secure by design** | Token never exposed to page scripts; constant-time auth; strict CORS |
| 🐳 **Docker-ready** | One command deploy with Nginx + Redis + Gunicorn |

---

## 🖼️ How It Works

```
You type in any field
        │
        ▼
  [Floating "Refine" button appears]
        │  click
        ▼
  [Bottom-sheet panel opens]
  ┌─────────────────────────────┐
  │  Original text displayed    │
  │  ○ Promptify  ○ Shorten ... │  ← preset chips
  │  [ Custom instruction...  ] │  ← or type your own
  │              [  Refine ✨ ] │
  └─────────────────────────────┘
        │  submit
        ▼
  Extension → Your Backend → Gemini API
        │
        ▼
  [Result panel]
  ┌─────────────────────────────┐
  │  Refined text shown here    │
  │  [Accept] [Modify] [Retry]  │
  └─────────────────────────────┘
        │  Accept
        ▼
  Text written back into the original field ✓
```

---

## 🗂️ Project Structure

```
Prompt/
├── backend/                    # Flask API
│   ├── app/
│   │   ├── routes/
│   │   │   ├── refine.py       # POST /api/v1/refine
│   │   │   ├── model.py        # GET/POST /api/v1/model
│   │   │   └── health.py       # GET /api/v1/health/*
│   │   ├── providers/
│   │   │   ├── base.py         # LLMProvider abstraction
│   │   │   └── gemini.py       # Gemini implementation + presets
│   │   ├── middleware/
│   │   │   └── auth.py         # Token verification
│   │   └── config.py           # Typed config from env vars
│   ├── Dockerfile
│   ├── docker-compose.yml      # backend + nginx + redis
│   ├── nginx.conf
│   └── requirements.txt
│
└── extension/                  # Chrome/Edge MV3 extension
    ├── manifest.json
    ├── config.js               # Backend URL + token
    ├── background/worker.js    # Service worker — all HTTP calls
    └── content/
        ├── detector.js         # Field focus detection
        ├── toggle.js           # Floating Refine button
        └── panel.js            # Full UI panel
```

---

## 🚀 Quick Start

### Prerequisites
- Docker & Docker Compose
- A [Google Gemini API key](https://aistudio.google.com/app/apikey)
- Chrome or Edge browser

---

### 1. Clone & Configure

```bash
git clone https://github.com/your-username/prompt.git
cd prompt/backend

cp .env.example .env
```

Edit `.env`:

```env
FLASK_ENV=production
GEMINI_API_KEY=your_gemini_api_key_here
PROMPT_BACKEND_TOKEN=your_strong_random_token_here   # 32+ random chars
PROMPT_ADMIN_TOKEN=another_strong_random_token        # for model switching
CORS_ALLOWLIST=chrome-extension://YOUR_EXTENSION_ID_HERE
LLM_MODEL=gemini-3-flash-preview
RATE_LIMIT_PER_MINUTE=5/minute
REDIS_URL=redis://redis:6379/0
```

> You'll get the extension ID in step 3. Come back and update `CORS_ALLOWLIST` then restart.

---

### 2. Start the Backend

```bash
docker compose up -d --build
```

Verify it's running:

```bash
curl http://localhost:8080/api/v1/health/live
# {"status": "ok"}
```

---

### 3. Load the Extension

1. Open Chrome → `chrome://extensions`
2. Enable **Developer Mode** (top-right toggle)
3. Click **Load unpacked** → select the `prompt/extension/` folder
4. Copy your **Extension ID** from the card that appears

Update `extension/config.js` with your backend URL and token:

```js
const PROMPT_CONFIG = {
  DEFAULT_BACKEND_URL: "http://localhost:8080/api/v1/refine",
  DEFAULT_BACKEND_TOKEN: "your_strong_random_token_here",
};
```

Update `CORS_ALLOWLIST` in `.env`:
```env
CORS_ALLOWLIST=chrome-extension://YOUR_EXTENSION_ID_HERE
```

Restart the backend:
```bash
docker compose down && docker compose up -d
```

Click the refresh icon on the extension card in `chrome://extensions`.

---

### 4. Try It

Go to any website with a text field (Gmail, ChatGPT, Notion, etc.), click inside it, and the **Refine** button will appear. Click it, pick a preset or type an instruction, and hit **Refine ✨**.

---

## 🔀 Switching Models

PROMPT supports multiple Gemini models you can switch at runtime:

| Model | ID | Best for |
|-------|----|---------|
| Gemini 3 Flash Preview | `gemini-3-flash-preview` | **Default** — fast, great quality |
| Gemini 2.5 Flash | `gemini-2.5-flash` | Most capable |
| Gemini 2.0 Flash | `gemini-2.0-flash` | Balanced |
| Gemini 3.1 Flash Lite Preview | `gemini-3.1-flash-lite-preview` | Fastest, lowest cost |

**Check current model:**
```bash
curl http://localhost:8080/api/v1/model \
  -H "X-Prompt-Token: your_token"
```

**Switch model (no restart needed):**
```bash
curl -X POST http://localhost:8080/api/v1/model \
  -H "Content-Type: application/json" \
  -H "X-Prompt-Token: your_token" \
  -H "X-Prompt-Admin-Token: your_admin_token" \
  -d '{"model": "gemini-2.5-flash"}'
```

---

## 🔌 API Reference

### `POST /api/v1/refine`

```http
POST /api/v1/refine
X-Prompt-Token: <token>
Content-Type: application/json

{
  "prompt": "The original text",
  "instruction": "Make it more formal",
  "modifiers": ["shorten"]
}
```

`instruction` **or** `modifiers` is required (not both mandatory — they can combine).

**Response:**
```json
{
  "refined": "The refined text output",
  "model": "gemini-3-flash-preview"
}
```

### `GET /api/v1/health/live` — Liveness probe (no auth)
### `GET /api/v1/health/ready` — Readiness probe, checks Redis (no auth)

---

## 🛡️ Security

- **Token verification** uses `hmac.compare_digest` — constant-time, timing-attack safe
- **CORS** enforced at two layers (Flask + Nginx) — only your extension ID is allowed
- **Gemini API key** lives only on the server — never sent to the browser
- **Content scripts** never see the backend token — only the service worker does
- **Rate limiting** at both Nginx (5 req/min) and Flask (Redis-backed, survives worker restarts)
- **Non-root Docker** — runs as `appuser` in an unprivileged container
- **No stack traces** in API error responses

---

## ⚙️ Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `GEMINI_API_KEY` | ✅ | — | Google AI API key |
| `PROMPT_BACKEND_TOKEN` | ✅ | — | Extension auth token |
| `PROMPT_ADMIN_TOKEN` | No | ← backend token | Admin token for model switching |
| `CORS_ALLOWLIST` | ✅ | — | `chrome-extension://ID` (comma-separated) |
| `LLM_MODEL` | No | `gemini-3-flash-preview` | Must be in supported list |
| `MAX_INPUT_CHARS` | No | `6000` | Max prompt length |
| `REQUEST_TIMEOUT_SEC` | No | `20` | Gemini call timeout |
| `RATE_LIMIT_PER_MINUTE` | No | `5/minute` | Per-IP rate limit |
| `REDIS_URL` | No (yes in Docker) | — | Redis connection string |
| `FLASK_ENV` | No | `production` | `development` for local testing |

---

## 🧑‍💻 Development

**Run backend locally (without Docker):**
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate        # Windows
pip install -r requirements.txt
cp .env.example .env          # fill in your values
flask --app "app:create_app()" run --port 8000
```

**Run tests:**
```bash
cd backend
pytest tests/
```

---

## 🐳 Production Deploy (AWS EC2)

```bash
# On your EC2 instance
git clone https://github.com/your-username/prompt.git
cd prompt/backend

# Configure environment
cp .env.example .env
nano .env   # fill in real values

# Deploy
docker compose up -d --build

# Check health
curl http://YOUR_EC2_IP:8080/api/v1/health/live
```

> **Recommended:** Put an AWS ALB with ACM certificate in front of your EC2 to enable HTTPS and encrypt the auth token in transit.

---

## 🗺️ Roadmap

- [x] Phase 0 — Project scaffold & rules
- [x] Phase 1 — Secure Flask backend (auth, rate limiting, Gemini integration)
- [x] Phase 2 — Extension UI (bottom-sheet panel, presets, field detection)
- [x] Production hardening (threading, Docker, Nginx, Redis, model switching)
- [ ] Phase 3 — Admin dashboard & usage analytics
- [ ] Phase 4 — AWS Secrets Manager + HTTPS via ALB
- [ ] Phase 5 — Per-user OAuth authentication

---

## 📄 License

MIT — see [LICENSE](LICENSE) for details.

---

<div align="center">

Built with ❤️ using [Google Gemini](https://ai.google.dev/) · [Flask](https://flask.palletsprojects.com/) · [Chrome Extensions MV3](https://developer.chrome.com/docs/extensions/mv3/)

</div>
