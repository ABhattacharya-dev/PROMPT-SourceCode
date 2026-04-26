# PROMPT Workflow

PROMPT is an extension that refines prompts in real time using a Flask backend and Gemini provider integration.

## Product Name
PROMPT

## Core Behavior
- Target browsers: Chrome and Edge.
- On selecting/focusing any editable field, a toggle should appear.
- User opens the panel, enters refinement instruction, and triggers refinement.
- Result must be shown in preview first with Accept/Reject.
- On Accept, refined text is applied to the active editable field.

## Stack
- Backend: Flask
- LLM (v1): Gemini
- Architecture must support adding other LLM providers later.

## Security and Production Requirements
- No provider API key leak to extension/client.
- Extension communicates with backend only.
- Enforce strong security baseline for production.
- Must be scalable, efficient, and AWS deployable.
- Include Docker, reverse proxy, HTTPS path, logging, monitoring.

## Auth Requirement
- No user auth in v1.
- Keep architecture ready for v2 sign-in where users can use their own account for Gemini API calls.

## Performance and Admin Scope
- Performance-focused implementation with low latency targets.
- Include usage analytics, key rotation capability, and model settings management.
- Add additional production-grade controls if needed.

## Execution Rule
- Work in phases: implementation plan first, then execute phases one by one.

## Current Status
- Implementation plan created in IMPLEMENTATION_PLAN.md.
- Phase 1 backend secure core scaffolding started and implemented.
- Phase 2 extension core scaffolding started and implemented.

