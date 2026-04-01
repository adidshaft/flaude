# Observability And Guardrails

## Current Signals

### Structured health

- API health exposes execution posture and deployment posture in `apps/api/src/server.ts`
- worker `/healthz` exposes database, execution, notification, and runtime posture in `apps/worker/src/index.ts`

### Structured events

- jobs, chat sessions, and terminal sessions emit events through `packages/db/src/index.ts#appendEvent`
- `packages/contracts/src/index.ts` defines one `auditContext` envelope for request, project, job, session, usage, runtime, and policy metadata
- orchestrator emits job, terminal, policy, and usage events in `packages/orchestrator/src/index.ts` using the same audit envelope
- API emits queueing, cancel, input, terminal-session lifecycle, and admin-control events in `apps/api/src/server.ts` using the same audit envelope
- risk events now preserve structured payloads, including audit context, instead of discarding that data on readback
- repeated policy-denial events can now merge by aggregation key so operators see one active signal with occurrence counts instead of raw duplicate noise
- public/mobile-facing job and event responses now project sanitized contracts instead of leaking raw queue/runtime payload shapes
- realtime websocket subscriptions now authorize the target entity before replay and reject over-capacity sockets or invalid cursors instead of streaming optimistically
- terminal output streaming now suppresses excess per-job line fan-out after the safety threshold and records that suppression in job payload state

### Guardrails

- command risk scoring in `packages/security/src/index.ts#calculateRiskScore`
- budget preflight in `packages/security/src/index.ts#checkBudget`
- workspace budget summary in `packages/db/src/index.ts#getUsageSummary`
- usage-entry reversal and job attachment in `apps/api/src/server.ts` plus `packages/db/src/index.ts`
- idempotency scopes in API request handling via `withIdempotency`

## Current Gaps

### Operator reconstruction is still partial

Operators can usually answer:

- which workspace
- which request
- which job
- which terminal session
- which project
- rough execution posture
- the bounded event timeline for one workspace via `GET /v1/admin/workspaces/:id/audit-events`

Operators cannot yet answer cleanly enough:

- the full decision chain across request to policy classification to runtime path to cost settlement without manually stitching together multiple entities
- which failures were due to policy, runtime health, sandbox health, or ledger race without correlating multiple stores manually
- how repeated duplicate attempts or output floods behaved over time without deeper aggregate signals
- one merged operator timeline that combines stream events with risk-register entries

### Cost guardrails are correct but not yet race-hard

- preflight budget checks now use `settled actuals + pending estimates`, which is more truthful than the earlier max-of-two-totals shortcut
- enqueue failures now reverse provisional usage entries, and queued jobs now attach usage entries back to concrete job ids for auditability
- concurrency is still not backed by a strict reservation lock, so bursty parallel requests can remain optimistic until a stronger ledger primitive lands

### Event model is richer but still incomplete

- request-scoped `requestId` and normalized `auditContext` now exist across chat, terminal, job, and risk-event paths
- single-request and single-entity reconstruction is much better than it was before this pass
- event sequence allocation still uses `max(seq)+1`, now guarded by retry-on-conflict and tests, but it still deserves a stronger allocator under heavy concurrent pressure
- there is now a bounded workspace-scoped stream-event timeline, but risk events and richer usage/operator aggregation still require separate queries
- realtime delivery is still interval-polled from the API process, so reconnect storms are narrowed and bounded rather than fully broker-hardened
- output suppression protects the event stream shape, but it is still not a full byte-level operator summary for noisy jobs

## Immediate Hardening Targets

1. merge risk-register context and noisy stream suppression into the workspace audit timeline
2. strengthen ledger and budget observability around estimate, reserve, settle, reverse, and duplicate paths
3. add broader abuse-focused tests for multi-socket reconnect storms, provider failure fan-out, and duplicate-submit loops
4. replace retry-based event sequencing with a stronger allocator if concurrent write pressure grows
