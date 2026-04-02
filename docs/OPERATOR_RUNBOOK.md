# Operator Runbook

Status date: 2026-04-02.

## What Flaude Is Supporting Right Now

- invited beta workspaces
- email/password mobile auth
- BYOK-first live provider use
- approved managed-provider workspaces only
- mobile Chat, Projects, CLI, Usage, and More within the current constrained posture

## First Checks For User Reports

1. Confirm workspace status, plan, and provider readiness before treating the issue as a client bug.
2. Confirm whether the user was signed out, rate-limited, blocked by billing posture, or blocked by provider readiness.
3. Check recent jobs, risk events, and billing posture before widening capability claims.

## Common Failure Modes

### Session looks stale after resume

- Ask the user to foreground the app once more or reopen it.
- The client now revalidates stored auth on startup and foreground; an expired session should resolve back to sign-in instead of staying half-signed-in.

### Chat turn appears duplicated or missing

- Check whether the first turn was retried under poor connectivity.
- The current client reuses first-turn idempotency keys, so duplicate threads should be less likely than before.
- If the user retried after a long ambiguous failure on CLI/build/deploy, confirm backend idempotency and final job state before asking them to retry again.

### Realtime seems stuck

- Confirm whether the socket failure was auth-related or non-retryable.
- The mobile client now tries refresh-and-reconnect before clearing a refreshable session.
- Non-retryable websocket errors still stop reconnect loops instead of spinning forever.
- If the app is still signed in but stale, compare `/v1/me`, job state, and event backlog before assuming data loss.

### Build or deploy feels missing

- Check project type first.
- Website preview/deploy and cloud-service package artifact flows are supported.
- Mobile-app build/deploy is intentionally unsupported and should stay fail-closed.

## What Still Requires Manual Follow-Through

- published Privacy Policy and Terms pages still need deployment at the configured external URLs
- the outside-the-app deletion route now exists in repo-owned config and docs, but still needs production publication
- real-device validation still needs to be executed against the manual matrix in `docs/TESTING.md` before broader rollout
- operator judgment on managed-provider approvals and rollout gating
- investigation of retry ambiguity when the user reports partial or delayed feedback outside the covered chat, CLI suggestion, terminal session, terminal command, build, or deploy intent scopes
- further cleanup of `More` so normal beta users see less operator density by default
