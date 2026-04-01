# Backend Hardening Progress

## Baseline

Status: phases 76 through 85 are open; this document starts from the repo state on 2026-04-01 before backend hardening changes for this cycle land

## Closure Matrix

| Area | Status | Evidence | Top edge cases | Immediate doc update |
| --- | --- | --- | --- | --- |
| Execution isolation | narrowed | `packages/security/src/index.ts#classifyCommand`, `packages/execution/src/index.ts#normalizeExecutionPolicy`, `packages/execution/src/index.ts#createManagedVendorSandboxAdapter`, `apps/sandbox/src/service.ts#createSandboxService`, `apps/api/src/config.ts#loadConfig`, `apps/worker/src/index.ts` | interpreter escape attempts on default local runner, over-trusting remote service with local executor, allowlist policy claimed without enforced egress | make adapter/executor truth explicit and default posture conservative |
| Terminal/session durability | narrowed | `apps/api/src/server.ts` terminal session routes, `packages/db/src/index.ts#claimNextRunnableJob`, `packages/db/src/index.ts#updateClaimedJob`, `packages/orchestrator/src/index.ts#handleCommandJob`, `apps/sandbox/src/service.ts` poll/input/cancel state | stale session replay, duplicate submit under reconnect, cancel races, partial replay after worker or sandbox restart | document exact lifecycle, input support rules, and non-PTY limits |
| Project-aware runtime context | narrowed | `packages/execution/src/index.ts#materializeProjectWorkspace`, `packages/orchestrator/src/index.ts#handleCommandJob`, `apps/api/src/server.ts#createJobMutation`, `docs/PROJECT_WORKING_DIRECTORY_MODEL.md` | UI over-implying mutable cwd, job result only carrying ephemeral workspace path, project/file attribution not rich enough for operators | separate project root truth from ephemeral run workspace truth |
| Build/deploy capability | narrowed | `apps/api/src/server.ts#getProjectArtifactCapability`, `apps/api/src/server.ts#createJobMutation`, `packages/execution/src/index.ts#buildStaticPreview`, `packages/execution/src/index.ts#buildCloudServicePackage`, `packages/execution/src/index.ts#createDeployArtifact` | package artifact mistaken for broad deploy support, unsupported project types not clearly separated in every contract | document exact artifact shapes and unsupported paths |
| Budgets/cost controls | narrowed | `packages/security/src/index.ts#checkBudget`, `apps/api/src/server.ts` chat/job preflight budget checks, `packages/db/src/index.ts#createUsageEntry`, `packages/db/src/index.ts#settleUsageEntry`, `packages/db/src/index.ts#getUsageSummary`, `packages/runtime/src/index.ts` pricing registry | quota race across concurrent requests, duplicate expensive actions, partial reversal after cancel/failure, estimated-vs-settled drift under retries | document unified pricing truth but open race-hardening work |
| Observability/operator confidence | narrowed | `packages/db/src/index.ts#appendEvent`, `apps/api/src/server.ts` health and event routes, `apps/worker/src/index.ts` `/healthz`, `packages/orchestrator/src/index.ts` event emission | operator cannot easily reconstruct policy decision chain, weak cross-surface correlation ids, output flood and denial visibility not summarized | document current event model and its gaps explicitly |

## Short Audit

### Backend capabilities that are truly solid

- pricing and settlement logic share one versioned registry
- build/deploy requests are routed truthfully by project type
- command policy is deny-first and blocks many high-risk local command classes
- terminal tabs already have durable session identity and one-active-command reservation

### Backend capabilities that still work under narrowed assumptions

- strong isolation only exists on the managed sandbox plus managed executor path
- post-spawn terminal input only exists on the remote service plus local executor path
- working-directory semantics are ephemeral per job, not a durable shell cwd
- budget enforcement is accurate in principle but still optimistic under concurrency

### Areas where the UI/docs could still over-imply if not tightened

- remote service is not the same thing as isolated executor
- line input is not PTY or interactive shell support
- deploy artifact does not mean hosted deploy target
- project-root clarity in mobile does not yet equal durable backend cwd semantics

### Highest-risk production blocker

Execution isolation remains the highest-risk blocker because the default runtime path is still local-process execution unless managed sandbox wiring is deliberately enabled.

## Phase Log

### Phase 76: Backend hardening audit and closure matrix

Status: in progress

What changed:

- audited the current runtime, sandbox, worker, API, DB, and pricing packages
- reconciled current docs against actual code paths
- established the baseline closure matrix and top blocker ordering

Edge cases found:

- policy strength changes materially with adapter/executor pairing
- budget checks happen before ledger mutation without a stronger reservation primitive
- terminal replay depends on events with per-entity sequence allocation that is not obviously race-hardened
- sandbox and worker restart recovery are covered in some paths, but chaos coverage is still selective

Deferred:

- code changes
- final closure labels after implementation

Tests observed as baseline evidence:

- `packages/security/src/index.test.ts`
- `packages/execution/src/index.test.ts`
- `apps/sandbox/src/service.test.ts`
- `apps/api/src/server.test.ts`
- `packages/orchestrator/src/index.test.ts`
- `packages/db/src/index.test.ts`

### Phase 77: Execution isolation enforcement

Status: completed

What changed:

- package-manager commands now require both an isolated executor and explicit allowlist egress instead of relying on classification alone
- execution-policy normalization now keys off real executor posture, not only adapter posture
- the sandbox service now re-validates command policy and egress requirements on direct execution requests instead of trusting upstream callers
- build and deploy helpers now fail closed when project context is missing

Edge cases found:

- managed vendor plus local executor still looks safer than it is unless executor truth is visible everywhere
- remote sandbox endpoints needed their own fail-closed validation path to avoid trust-by-proxy
- package-manager workflows were the clearest example of classification truth drifting away from execution-policy truth

Deferred:

- host-environment reduction on the local runner
- broader command abuse coverage beyond package-manager and interpreter cases

Tests added:

- package-manager allowlist gating in `packages/security/src/index.test.ts`
- fail-closed execution-policy enforcement in `packages/execution/src/index.test.ts`
- direct sandbox-service policy rejection coverage in `apps/sandbox/src/service.test.ts`

### Phase 78: Terminal/session protocol hardening

Status: completed

What changed:

- terminal-session release now uses current-job ownership checks before clearing a running tab
- queued-command error cleanup and cancel paths now avoid clearing a tab that has already been re-owned by a newer command
- orchestrator terminal-finish handling now releases sessions only when the finished job still owns the tab

Edge cases found:

- stale worker completion or cancel handling can otherwise clear a newer command from the same tab
- session replay truth depends on not losing the active owner pointer during recovery paths

Deferred:

- stronger replay-sequence hardening under concurrent event writers
- reconnect-storm coverage and richer operator-facing status transitions

Tests added:

- terminal-session compare-and-swap release coverage in `packages/db/src/index.test.ts`

### Phase 81: Cost guards and runtime budgeting under stress

Status: in progress

What changed:

- budget forecasting now uses `settled actuals + pending estimates` instead of the blunter `max(estimated, settled)` shortcut
- usage entries are now linked back to the queued job after creation so audit trails can attribute spend to a concrete run
- enqueue failures now reverse the provisional usage reservation instead of leaving orphaned pending spend behind
- usage summary data now carries explicit pending-versus-settled counters and estimate totals for reconciliation views

Edge cases found:

- budget preflight still is not a full reservation lock under concurrency, so bursty parallel requests remain a future hardening target
- terminal usage settlement needs to stay monotonic so late retries or cancel paths cannot overwrite an already settled outcome

Deferred:

- stronger transactional reservation semantics for budget checks under concurrency
- broader retry and duplicate-submit stress coverage for chat-turn budgeting

Tests added:

- API coverage for `settled + pending` budget enforcement in `apps/api/src/server.test.ts`
- API coverage for usage-entry-to-job linkage in `apps/api/src/server.test.ts`
- DB coverage for usage-entry attachment and first-settlement preservation in `packages/db/src/index.test.ts`
