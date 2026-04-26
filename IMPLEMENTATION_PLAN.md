# PROMPT - Implementation Plan

## Product Goal
Build a production-grade browser extension (Chrome + Edge) named PROMPT that detects editable fields, opens a refinement toggle/UI, sends prompt refinement requests securely to a Flask backend, previews refined output, and applies changes only after user Accept.

## Confirmed Requirements
- Extension targets: Chrome and Edge.
- Editable field support: all editable inputs/areas/contenteditable.
- UX flow: Preview first, then Accept/Reject.
- Provider now: Gemini.
- Security: strong baseline across transport, app, infra, and secrets.
- Auth: no end-user auth in v1, but architecture ready for v2 sign-in.
- Deployment: AWS-ready with Docker, reverse proxy, HTTPS, logging, monitoring.
- LLM architecture: provider abstraction for future LLM plug-ins.
- Performance: low-latency design with measurable SLOs.
- Admin scope: usage analytics, key rotation, model settings, and extensibility.

## Architecture (High Level)
- Browser extension (Manifest V3): content script + injected UI + background worker.
- Backend API (Flask): stateless API with provider abstraction and security middleware.
- Reverse proxy: Nginx for TLS termination, security headers, and request filtering.
- Data stores:
  - Redis for rate limiting, cache, and short-lived metadata.
  - PostgreSQL for analytics/events/config audit trail.
- Observability: structured logs, Prometheus metrics, health checks.
- Secrets and config: env-based locally, AWS Secrets Manager in production.

## Phase Plan

### Phase 0 - Foundation Decisions (Done)
- Confirmed product scope and constraints.
- Locked primary architecture and stack.

### Phase 1 - Backend Secure Core (Current)
Deliverables:
- Flask app factory and modular package structure.
- Core APIs:
  - POST /api/v1/refine
  - GET /api/v1/health/live
  - GET /api/v1/health/ready
- Gemini provider behind LLM interface.
- Security baseline:
  - strict CORS allowlist for extension origin ids
  - API key stored server-side only
  - extension-to-backend shared token (service-to-service style)
  - per-IP and per-client rate limiting
  - input size caps and request timeouts
  - security headers via reverse proxy
- Config system:
  - model settings abstraction
  - provider selection (Gemini now, pluggable later)
- Initial usage analytics event capture.
- Dockerfile + compose + Nginx reverse proxy skeleton.

Exit criteria:
- Refine endpoint works end-to-end with Gemini in local containerized setup.
- No provider key exposed to extension.
- Baseline logs and metrics visible.

### Phase 2 - Extension Core UX (Next)
Deliverables:
- Manifest V3 extension for Chrome and Edge.
- Editable field detection engine (input, textarea, contenteditable).
- Floating toggle and prompt panel.
- Preview flow with Accept/Reject.
- Secure request path to backend using extension service token.
- Retry and timeout handling for resilience.

Exit criteria:
- User can refine selected text and accept result in supported fields.

### Phase 3 - Admin and Governance
Deliverables:
- Model settings endpoint and storage-backed configuration.
- Key rotation workflow and safe reload (no restart needed where possible).
- Usage analytics dashboard API primitives.
- Config audit logging.

Exit criteria:
- Admin can rotate key, change model, and inspect usage metrics safely.

### Phase 4 - Production Hardening (AWS)
Deliverables:
- AWS deployment architecture:
  - ECS Fargate or EC2 dockerized deployment
  - ALB + ACM TLS
  - WAF baseline rules
  - CloudWatch log shipping
  - Secrets Manager integration
- Performance optimizations:
  - connection pooling
  - caching strategy for repeated refinements where valid
  - p95 latency dashboards and alarms
- Reliability:
  - readiness/liveness wired into orchestrator
  - graceful shutdown and rolling update strategy

Exit criteria:
- Production deployment with monitoring and alarms in place.

### Phase 5 - V2 Readiness (User Sign-In)
Deliverables:
- Pluggable auth boundary (currently disabled).
- User-linked provider key support design.
- Tenant-aware rate limits and usage tracking.

Exit criteria:
- Auth integration can be added with minimal refactor.

## Security Checklist (Must-Have)
- Keep Gemini API key only on backend.
- Enforce HTTPS in production.
- Restrict CORS and validate extension origin.
- Validate and sanitize all input payloads.
- Add request body size limit and timeout guardrails.
- Apply rate limits and abuse protection.
- Store secrets in AWS Secrets Manager.
- Log security events and failed validations.
- Periodically rotate service credentials.

## Performance Targets (Initial)
- p50 refine latency: <= 900 ms (excluding model tail spikes).
- p95 refine latency: <= 2000 ms.
- API error rate: < 1% under normal traffic.
- cold start minimization via warm containers and efficient imports.

## Immediate Execution Order
1. Implement Phase 1 backend secure core.
2. Verify with local dockerized smoke tests.
3. Start Phase 2 extension skeleton and integrate API flow.
