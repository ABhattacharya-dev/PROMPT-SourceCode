# PROMPT

PROMPT is a production-oriented browser extension system (Chrome + Edge) with a Flask backend that refines prompts in editable fields using Gemini through a secure server-side architecture.

## Implemented So Far
- Phase plan documented in IMPLEMENTATION_PLAN.md.
- Backend Phase 1 scaffold:
  - Secure Flask API with refine endpoint and health endpoints.
  - LLM provider abstraction with Gemini provider.
  - CORS/token/rate-limit baseline.
  - Docker, Nginx reverse proxy, and Redis compose setup.
- Extension Phase 2 initial scaffold:
  - Editable field detection.
  - Floating toggle button.
  - Preview + Accept/Reject flow.
  - Background worker backend request path.
  - Options page for backend URL and shared token.

## Backend Quick Start
1. Copy backend/.env.example to backend/.env and fill values.
2. Run docker compose:
   - cd backend
   - docker compose up --build
3. API base URL:
   - http://localhost:8080/api/v1

## Extension Quick Start
1. Open Chrome or Edge extension developer mode.
2. Load unpacked extension from extension folder.
3. Open extension options and set:
   - Backend URL: http://localhost:8080/api/v1/refine
   - Backend token: must match PROMPT_BACKEND_TOKEN in backend .env

## Next Steps
- Add persistent analytics store and model settings endpoints.
- Add key rotation endpoint/workflow.
- Add automated tests and CI checks.
- Harden deployment for AWS (ALB, ACM, WAF, CloudWatch, Secrets Manager).
