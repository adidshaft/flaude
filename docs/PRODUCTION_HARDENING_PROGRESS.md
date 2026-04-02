# Production Hardening Progress

Status date: 2026-04-02.

## Current State

Flaude now reads like a dependable invited-beta mobile workspace, not a broad consumer launch. The strongest remaining risks are operational follow-through and a few recovery paths, not basic product-identity drift.

## Completed In This Pass

- added startup and foreground session reconciliation so stored auth is checked against server truth before the restored workspace becomes authoritative
- stopped realtime reconnect loops on auth-invalid or non-retryable websocket errors
- made the first chat turn replay-safe by reusing the same chat-session and message idempotency keys across an ambiguous retry
- tightened project build/deploy recovery by refreshing project, overview, and jobs state together
- reduced noisy mobile auth logging
- added tests for session recovery, realtime error parsing, and duplicate chat-session creation
- created the production-hardening plan, decision register, reliability model, and operator runbook

## What This Improved

- stale or revoked sessions are less likely to look healthy after app restart
- reconnect failures now degrade intentionally instead of looping blindly
- duplicate first-turn chat threads are much less likely under lag or retry pressure
- operator and product constraints are easier to audit from docs without reverse-engineering the code

## Still Explicitly Not Done

- published legal pages still need the outside-the-app deletion route
- AI disclosure acknowledgment is still device-local rather than server-audited
- physical-device validation is still lighter than rendered and helper coverage
- CLI, build, and deploy retries still use per-attempt keys rather than persisted retry intents across every ambiguous failure

## Current Launch/Posture View

- invited beta: yes
- operator-gated: yes
- BYOK-first by default: yes
- managed-provider access only for approved workspaces: yes
- billing outside the app: yes
- full PTY or remote-desktop promise: no
- broad deploy-anything promise: no

## Verification

Last verified on 2026-04-02:

- `pnpm typecheck`
- `pnpm test`
- `pnpm build`
