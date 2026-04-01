# Backend Hardening Plan

## Purpose

This document is the execution-depth plan for phases 76 through 85.

It exists to close backend reality gaps that still sit behind the current mobile UX:

- execution isolation that is policy-driven but still adapter-sensitive
- terminal/runtime behavior that is durable but not yet production-hard in every failure path
- project-aware execution context that is real per job but not yet fully durable as a runtime contract
- build/deploy capability that is honest but still narrow
- budget and cost controls that share one pricing registry but still need stronger race handling
- observability that now records request-scoped audit context and event replay truth, but is not yet rich enough for operator-grade reconstruction

## Baseline Assessment

### Strong already

- versioned pricing and settlement source of truth is centralized in `packages/runtime/src/index.ts`
- build/deploy job routing is already scoped by project type in `apps/api/src/server.ts`
- command classification is deny-first and blocks most dangerous local-process paths in `packages/security/src/index.ts`
- terminal tabs already enforce one active command per session through `apps/api/src/server.ts` and `packages/db/src/index.ts`
- managed sandbox requests already use signed internal requests, nonce replay protection, and optional service identity

### Highest-risk blocker

The highest-risk production blocker is still execution isolation truth.

Today the default environment posture in `apps/api/src/config.ts` and `apps/worker/src/index.ts` is:

- `FLAUDE_EXECUTION_ADAPTER_KIND=local_process`
- `FLAUDE_SANDBOX_EXECUTOR_KIND=local_process`

That means strong isolation language is only valid when the active path is explicitly:

- `adapterKind=managed_vendor`
- `executorKind=managed_vendor`

Everything else must be treated as narrowed execution with app-level command policy, not strong sandboxing.

## Closure Matrix

| Area | Current label | Why |
| --- | --- | --- |
| Execution isolation | narrowed | policy is deny-first, but real enforcement strength still depends on adapter/executor pairing |
| Terminal/session durability | narrowed | sessions, replay, and cancel exist, but no PTY and some recovery semantics remain partial |
| Project-aware runtime context | narrowed | project files and working directory are materialized per job, but there is still no durable mutable cwd contract |
| Build/deploy capability | narrowed | truthful and routed by project type, but still only supports preview/package artifact flows |
| Budgets/cost controls | narrowed | pricing is unified, but budget reservation and settlement are not yet transaction-hard under concurrency |
| Observability/operator confidence | narrowed | events, risk payloads, and request-scoped audit context now exist, but cross-surface correlation and operator reconstruction are still beta-grade |

## Phase Plan

### Phase 76: Backend hardening audit and closure matrix

Status: completed

Deliverables:

- `docs/BACKEND_HARDENING_PLAN.md`
- `docs/BACKEND_HARDENING_PROGRESS.md`
- baseline truth models for execution, terminal runtime, build/deploy, observability, and testing

### Phase 77: Execution isolation enforcement

Priority: highest

Focus:

- make adapter/executor truth fail closed
- narrow or block command classes that still rely on over-optimistic runtime assumptions
- remove any remaining ambiguity between policy metadata and actual runtime enforcement

### Phase 78: Terminal/session protocol hardening

Focus:

- strengthen lifecycle and status transitions
- tighten replay ordering and stale-session recovery
- improve duplicate-submit, cancel, and reconnect handling

### Phase 79: Project-aware runtime context

Status: completed in narrowed form

Focus:

- make project root and execution context first-class in backend payloads
- keep working-directory semantics truthful and durable
- improve attribution from job to project root and file set

### Phase 80: Build/deploy capability model hardening

Status: completed in narrowed form

Focus:

- keep capability routing exact by project type
- make unsupported paths fail earlier and more explicitly
- separate preview, build-package, and deploy-artifact language in contracts and docs

### Phase 81: Cost guards and runtime budgeting under stress

Focus:

- close budget races between preflight and ledger writes
- harden retries, reversals, and duplicate expensive actions
- keep usage truth aligned under concurrent activity

### Phase 82: Observability and audit trail improvements

Status: completed in narrowed form

Focus:

- add stronger correlation across workspace, project, thread, session, job, runtime, and policy decision
- make denials and failures operator-traceable
- keep pushing toward one operator query surface instead of forcing per-entity replay stitching

### Phase 83: Abuse, chaos, and failure-mode testing

Status: in progress

Focus:

- reconnect storms
- duplicate requests
- sandbox restart
- worker restart mid-task
- budget races
- blocked-command loops
- output flooding

### Phase 84: Runtime and screen-contract cleanup

Status: in progress

Focus:

- normalize runtime payloads
- reduce backend leakage into screen-facing contracts
- make status enums easier to reason about

### Phase 85: Production-leaning closure audit

Status: in progress

Focus:

- mark every backend limitation as fully closed, narrowed honestly, gated, or blocked external
- update all truth docs to match shipped implementation exactly

## Immediate Implementation Order

1. execution isolation enforcement
2. terminal/session protocol hardening
3. budget race and observability improvements
4. project-aware runtime and build/deploy contract cleanup
5. adversarial tests and final audit
