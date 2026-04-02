# Production Hardening Progress

Status date: 2026-04-02.

## Current State

Flaude now reads like a dependable invited-beta mobile workspace, not a broad consumer launch. The strongest remaining risks are operational follow-through and a few recovery paths, not basic product-identity drift.

## Completed In This Pass

- kept startup and foreground session reconciliation so stored auth is checked against server truth before the restored workspace becomes authoritative
- upgraded realtime auth recovery so refreshable sessions reconnect instead of dropping immediately to sign-in
- changed chat prompt assembly to use a wider recent window plus deterministic compact summaries instead of a count-only placeholder
- removed the extra chat-history count query from the hot send path
- reduced noisy API auth logging in test and launch-safe environments
- added an explicit Account Deletion route to the auth legal links and repo-owned privacy-policy source
- moved AI disclosure acknowledgment from device-local-only storage to a server-backed per-user workspace/provider record, while keeping a local cache for restore
- extended persisted retry intents to build, deploy, and post-spawn CLI input so ambiguous retries reuse the original user intent more consistently
- added tests for richer compacted-history summaries and realtime auth-recovery decisions
- refreshed the production-hardening plan, decision register, launch audit, context model, reliability model, and operator runbook

## What This Improved

- stale or revoked sessions are less likely to look healthy after app restart
- refreshable realtime failures now recover intentionally instead of logging the user out too early
- duplicate first-turn chat threads are much less likely under lag or retry pressure
- chat preserves more nearby thread continuity with less context waste and less backend work
- first-use provider disclosure now survives device changes and account restore instead of relying on one handset's local storage alone
- project and terminal actions now behave more like chat under ambiguous retries because the mobile client reuses persisted intent keys
- operator and product constraints are easier to audit from docs without reverse-engineering the code

## Still Explicitly Not Done

- published legal pages still need to be deployed at the configured external URLs
- the outside-the-app deletion route now exists in repo-owned config and docs, but still needs production publication
- physical-device validation still needs actual execution against the explicit manual matrix in `docs/TESTING.md`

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
