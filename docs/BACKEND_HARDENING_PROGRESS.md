# Backend Hardening Progress

## Current Baseline

Date: `2026-04-01`

### Solid

- pricing and settlement logic are centralized in `packages/runtime/src/index.ts`
- terminal tabs already reserve one active command at a time
- build/deploy support is explicitly gated by project type in `apps/api/src/server.ts`
- managed sandbox mode already fails closed when the adapter is selected but not configured

### Narrowed

- execution isolation still varies materially by adapter and executor path
- the remote execution service can still be backed by a local-process executor
- post-spawn terminal input is line-based only and only exists on the remote-service plus local-executor path
- project working-directory truth is still per-job materialization, not durable shell cwd continuity
- budget enforcement uses shared pricing, but concurrent preflight and settlement behavior still needs stronger proof
- operator observability exists, but correlation and chaos coverage are not yet incident-grade

### Misleading Risk To Remove

- `managed_vendor` is not enough by itself to justify “isolated sandbox” language
- deny-all egress is a policy shape everywhere, but it is only a strong enforcement claim on the executor paths that can really enforce it
- terminal sessions are durable, but they do not imply PTY, byte-stream stdin, or persistent shell state

### Highest-Risk Blocker

Execution isolation is still the top production blocker because the backend can present a safer-looking execution posture than the active executor path actually provides unless the contract stays extremely explicit and fail-closed.

## Phase Log

### Phase 76: baseline started

- audited docs plus `packages/security`, `packages/execution`, `packages/orchestrator`, `packages/db`, `apps/api`, `apps/worker`, and `apps/sandbox`
- created the backend hardening plan and truth-model scaffolding
- next focus: execution isolation enforcement and terminal/session hardening

## Open Edge Cases Carrying Into This Cycle

- worker restart after remote execution acceptance but before durable journal persistence
- duplicate terminal command submits that race across idempotency and session reservation
- budget checks that can pass concurrently before estimates settle
- remote-service executions that are durable but still not truly isolated
- log flooding and output truncation behavior under noisy commands
- unsupported build/deploy paths that need sharper reasons and metadata
