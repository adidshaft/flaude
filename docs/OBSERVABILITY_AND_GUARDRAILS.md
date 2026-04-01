# Observability And Guardrails

## Current Signals

### Structured health

- API health exposes execution posture and deployment posture in `apps/api/src/server.ts`
- worker `/healthz` exposes database, execution, notification, and runtime posture in `apps/worker/src/index.ts`

### Structured events

- jobs, chat sessions, and terminal sessions emit events through `packages/db/src/index.ts#appendEvent`
- orchestrator emits job, terminal, policy, and usage events in `packages/orchestrator/src/index.ts`
- API emits queueing, cancel, input, and terminal-session lifecycle events in `apps/api/src/server.ts`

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
- which job
- which terminal session
- rough execution posture

Operators cannot yet answer cleanly enough:

- the full decision chain from request to policy classification to runtime path to cost settlement
- which failures were due to policy, runtime health, sandbox health, or ledger race without correlating multiple stores manually
- how repeated duplicate attempts or output floods behaved over time without deeper aggregate signals

### Cost guardrails are correct but not yet race-hard

- preflight budget checks now use `settled actuals + pending estimates`, which is more truthful than the earlier max-of-two-totals shortcut
- enqueue failures now reverse provisional usage entries, and queued jobs now attach usage entries back to concrete job ids for auditability
- concurrency is still not backed by a strict reservation lock, so bursty parallel requests can remain optimistic until a stronger ledger primitive lands

### Event model is useful but thin

- there is no explicit cross-cutting correlation id separate from entity ids
- policy denials and execution posture are not yet normalized into one audit schema
- event sequence allocation uses `max(seq)+1`, which deserves harder scrutiny under concurrent append pressure

## Immediate Hardening Targets

1. add stronger correlation fields across workspace, project, session, job, runtime path, and policy result
2. make policy decisions and executor posture visible in audit events, not only inferred from payloads
3. strengthen ledger and budget observability around estimate, reserve, settle, reverse, and duplicate paths
4. add abuse-focused tests for blocked-command loops, reconnect storms, and output floods
