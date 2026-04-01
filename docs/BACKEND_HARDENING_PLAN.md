# Backend Hardening Plan

## Goal

Move Flaude from a UX-forward release candidate toward a backend that is safer, more durable, more attributable, and more honest about what the runtime can and cannot do today.

## Baseline Truth

- Execution safety is **narrowed**, not universally isolated.
- Terminal sessions are **durable**, but they are still a job-backed command workbench rather than a PTY shell.
- Project-aware runtime context is **partly real** and partly a per-job materialized-workspace approximation.
- Build/deploy support is **real but narrow**:
  - `website`: preview artifact build and deploy artifact creation
  - `cloud-service`: package build and deploy artifacts
  - `mobile-app`: unsupported and must stay fail-closed
- Budget and usage pricing are **more solid** than the execution layer, but concurrency and failure reconciliation still need hardening.
- Observability and operator reconstruction exist, but incident-grade auditability is still **narrowed**.

## Closure Matrix

| Area | Current state | Why | Next move |
| --- | --- | --- | --- |
| Execution isolation | narrowed | `packages/security/src/index.ts` blocks risky commands, but strong isolation only exists on the managed executor path; `local_process` remains a real runtime path in `packages/execution/src/index.ts` | fail closed when stronger guarantees are implied, reduce ambiguous capability surfaces, add adversarial policy tests |
| Terminal/session protocol | narrowed | sessions, job reservation, replay, cancel, and line-input plumbing exist across `apps/api/src/server.ts`, `packages/orchestrator/src/index.ts`, and `packages/db/src/index.ts`, but recovery semantics remain subtle under retries/restarts | harden state transitions, replay ordering, idempotency, stale recovery, and operator-visible status truth |
| Project-aware runtime context | narrowed | the backend materializes a per-job workspace, but this is not a persistent mutable cwd | make runtime attribution and project-root language exact in payloads, events, and manifests |
| Build/deploy capability | narrowed | capability routing is explicit in `apps/api/src/server.ts`, but artifact semantics and unsupported-path handling can still be sharper | harden project-type routing, payload labeling, and unsupported-path tests |
| Budgets and cost guards | narrowed | shared pricing is centralized in `packages/runtime/src/index.ts`, but preflight/settlement races still need stronger guarantees under concurrency | strengthen reservation/reversal/retry behavior and test concurrent edge cases |
| Observability and auditability | narrowed | durable events and risk events exist, but correlation across workspace/project/thread/session/job/runtime path is incomplete | enrich event payloads, normalize operator-facing truth, and test failure-path attribution |

## Phases

### Phase 76

- establish the closure matrix and baseline docs

### Phase 77

- harden execution isolation and policy enforcement

### Phase 78

- harden terminal/session lifecycle, replay, cancel, and reconnect behavior

### Phase 79

- make runtime attribution more project-aware and truthful

### Phase 80

- sharpen build/deploy capability routing and unsupported-path behavior

### Phase 81

- strengthen budget enforcement and settlement behavior under stress

### Phase 82

- improve structured observability and operator audit trails

### Phase 83

- add adversarial and failure-mode coverage

### Phase 84

- clean up runtime/screen contracts that drifted during prior phases

### Phase 85

- re-audit the backend truth and close or explicitly gate remaining limitations

## Success Criteria

- no backend safety claim is stronger than actual enforcement
- terminal behavior is durable and explicit without implying PTY semantics
- project-linked execution is more attributable in code, events, and docs
- unsupported build/deploy paths fail closed with truthful reasons
- budget and usage behavior stay coherent under retries and concurrent work
- operators can reconstruct runtime decisions, failures, and policy denials with less guesswork
