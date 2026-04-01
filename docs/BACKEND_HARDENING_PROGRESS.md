# Backend Hardening Progress

## Baseline

Status: phases 76 through 80 are materially landed in the repo, phase 81 is narrowed but not race-hard, and phases 82 through 85 are now partly implemented but still open on operator tooling, chaos coverage, and final closure reporting.

## Closure Matrix

| Area | Status | Evidence | Top edge cases | Immediate doc update |
| --- | --- | --- | --- | --- |
| Execution isolation | narrowed | `packages/security/src/index.ts#classifyCommand`, `packages/execution/src/index.ts#normalizeExecutionPolicy`, `packages/execution/src/index.ts#createManagedVendorSandboxAdapter`, `apps/sandbox/src/service.ts#createSandboxService`, `apps/api/src/config.ts#loadConfig`, `apps/worker/src/index.ts` | interpreter escape attempts on default local runner, over-trusting remote service with local executor, allowlist policy claimed without enforced egress | make adapter/executor truth explicit and default posture conservative |
| Terminal/session durability | narrowed | `apps/api/src/server.ts` terminal session routes, `packages/db/src/index.ts#claimNextRunnableJob`, `packages/db/src/index.ts#updateClaimedJob`, `packages/orchestrator/src/index.ts#handleCommandJob`, `apps/sandbox/src/service.ts` poll/input/cancel state | stale session replay, duplicate submit under reconnect, cancel races, partial replay after worker or sandbox restart | document exact lifecycle, input support rules, and non-PTY limits |
| Project-aware runtime context | narrowed | `packages/execution/src/index.ts#materializeProjectWorkspace`, `packages/orchestrator/src/index.ts#handleCommandJob`, `apps/api/src/server.ts#createJobMutation`, `docs/PROJECT_WORKING_DIRECTORY_MODEL.md` | UI over-implying mutable cwd, job result only carrying ephemeral workspace path, project/file attribution not rich enough for operators | separate project root truth from ephemeral run workspace truth |
| Build/deploy capability | narrowed | `apps/api/src/server.ts#getProjectArtifactCapability`, `apps/api/src/server.ts#createJobMutation`, `packages/execution/src/index.ts#buildStaticPreview`, `packages/execution/src/index.ts#buildCloudServicePackage`, `packages/execution/src/index.ts#createDeployArtifact` | package artifact mistaken for broad deploy support, unsupported project types not clearly separated in every contract | document exact artifact shapes and unsupported paths |
| Budgets/cost controls | narrowed | `packages/security/src/index.ts#checkBudget`, `apps/api/src/server.ts` chat/job preflight budget checks, `packages/db/src/index.ts#createUsageEntry`, `packages/db/src/index.ts#settleUsageEntry`, `packages/db/src/index.ts#getUsageSummary`, `packages/runtime/src/index.ts` pricing registry | quota race across concurrent requests, duplicate expensive actions, partial reversal after cancel/failure, estimated-vs-settled drift under retries | document unified pricing truth but open race-hardening work |
| Observability/operator confidence | narrowed | `packages/contracts/src/index.ts#auditContextSchema`, `packages/contracts/src/index.ts#adminAuditEventSchema`, `packages/db/src/index.ts#appendEvent`, `packages/db/src/index.ts#listWorkspaceEvents`, `apps/api/src/server.ts` audited event helpers plus `/v1/admin/workspaces/:id/audit-events`, `packages/orchestrator/src/index.ts#appendJobEvent`, `apps/api/src/server.test.ts`, `apps/api/src/server.launch.test.ts`, `packages/db/src/index.test.ts` | workspace-scoped operator timeline now exists for stream events, but risk events still live in a separate register, noisy output is not collapsed, and concurrent append pressure still relies on retry rather than a dedicated allocator | document the audit envelope, bounded timeline filters, and remaining operator gaps explicitly |

## Short Audit

### Backend capabilities that are truly solid

- pricing and settlement logic share one versioned registry
- build/deploy requests are routed truthfully by project type
- command policy is deny-first and blocks many high-risk local command classes
- terminal tabs already have durable session identity and one-active-command reservation
- project execution workspaces are materialized per job with path-escape rejection
- request-scoped audit context now survives through job, terminal, chat, and risk-event flows
- event replay ordering and concurrent append retry behavior are covered by automated tests

### Backend capabilities that still work under narrowed assumptions

- strong isolation only exists on the managed sandbox plus managed executor path
- post-spawn terminal input only exists on the remote service plus local executor path
- working-directory semantics are ephemeral per job, not a durable shell cwd
- budget enforcement is accurate in principle but still optimistic under concurrency
- auditability is materially better for whole-workspace event reconstruction, but risk-event review and noisy line-level output still require separate/operator judgment

### Areas where the UI/docs could still over-imply if not tightened

- remote service is not the same thing as isolated executor
- line input is not PTY or interactive shell support
- deploy artifact does not mean hosted deploy target
- project-root clarity in mobile does not yet equal durable backend cwd semantics

### Highest-risk production blocker

Execution isolation remains the highest-risk blocker because the default runtime path is still local-process execution unless managed sandbox wiring is deliberately enabled.

## Phase Log

### Phase 76: Backend hardening audit and closure matrix

Status: completed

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

### Phase 79: Project-aware runtime context

Status: completed in narrowed form

What changed:

- execution flows now materialize a per-job project workspace through `packages/execution/src/index.ts#materializeProjectWorkspace`
- job creation and worker execution keep project attribution threaded through `apps/api/src/server.ts#createJobMutation` and `packages/orchestrator/src/index.ts`
- the backend truth now matches the UI posture: project root is real, but mutable shell cwd is still not

Edge cases found:

- project attribution is durable at job level, but operator views still do not summarize file-level effects across jobs
- ephemeral working directories can still be confused with a persistent shell cwd if downstream consumers flatten the distinction

Deferred:

- richer project/file attribution in audit views
- explicit project-root summaries on every operator-facing event stream

Tests observed:

- workspace materialization and path-escape rejection in `packages/execution/src/index.test.ts`
- project-backed run/build/deploy routing in `apps/api/src/server.test.ts`

### Phase 80: Build/deploy capability model hardening

Status: completed in narrowed form

What changed:

- project-type routing is fail-closed and only accepts `website` and `cloud-service`
- website builds stay scoped to preview/deploy artifacts, while cloud-service builds stay scoped to package artifacts
- unsupported `mobile-app` build/deploy routes now fail with explicit supported-type metadata

Edge cases found:

- cloud-service deploy wording can still be over-read as hosted runtime support unless package-artifact language stays explicit everywhere
- artifact metadata is clearer than before, but still not operator-queryable as one normalized audit timeline

Deferred:

- broader hosted deploy support
- richer artifact telemetry and operator summaries

Tests observed:

- unsupported-path and cloud-service routing coverage in `apps/api/src/server.test.ts`
- package artifact manifest coverage in `packages/execution/src/index.test.ts`
- cloud-service artifact lifecycle coverage in `packages/orchestrator/src/index.test.ts`

### Phase 81: Cost guards and runtime budgeting under stress

Status: in progress

What changed:

- budget forecasting now uses `settled actuals + pending estimates` instead of the blunter `max(estimated, settled)` shortcut
- usage entries are now linked back to the queued job after creation so audit trails can attribute spend to a concrete run
- enqueue failures now reverse the provisional usage reservation instead of leaving orphaned pending spend behind
- usage summary data now carries explicit pending-versus-settled counters and estimate totals for reconciliation views
- idempotency now uses an atomic claim/complete/release flow instead of `read -> act -> save`, so concurrent same-key chat and terminal submits reuse one side effect instead of racing duplicate jobs or usage reservations
- same-key idempotency reuse now fails closed with `409 idempotency_key_reused_with_different_request` when the request body changes

Edge cases found:

- budget preflight still is not a full reservation lock under concurrency, so bursty parallel requests remain a future hardening target
- terminal usage settlement needs to stay monotonic so late retries or cancel paths cannot overwrite an already settled outcome
- pending idempotency claims still rely on bounded polling and release-on-failure rather than a stronger long-lived reservation primitive

Deferred:

- stronger transactional reservation semantics for budget checks under concurrency
- broader duplicate-settlement and retry stress coverage beyond the new same-key route-level collapse proofs

Tests added:

- API coverage for `settled + pending` budget enforcement in `apps/api/src/server.test.ts`
- API coverage for usage-entry-to-job linkage in `apps/api/src/server.test.ts`
- DB coverage for usage-entry attachment and first-settlement preservation in `packages/db/src/index.test.ts`
- DB coverage for idempotency claim, completion, mismatch, and release behavior in `packages/db/src/index.test.ts`
- API coverage for concurrent same-key chat and terminal submit reuse plus mismatched body rejection in `apps/api/src/server.test.ts`

### Phase 82: Observability and audit trail improvements

Status: completed in narrowed form

What changed:

- stream events now carry a normalized `auditContext` contract instead of relying on ad hoc payload inspection
- API queueing, terminal, cancel, input, and admin-control flows now write audited events and risk payloads with request-scoped correlation
- worker-emitted job, chat, usage, and terminal events now preserve the same audit envelope
- event append now retries unique-sequence collisions so concurrent writers keep a complete ordered stream instead of dropping events

Edge cases found:

- `requestId` is useful for reconstructing a single request, but there is still no single operator timeline across workspace, project, session, job, and risk state
- event ordering is now well covered and resilient under concurrent append retries, but it still depends on `max(seq)+1` rather than a dedicated allocator
- risk events now preserve audit payloads, but operator views still need better aggregate filtering and flood summaries

Deferred:

- cross-surface operator timeline queries and richer drill-down tooling
- stronger output-flood and abuse aggregation
- dedicated sequence allocation beyond retry-on-conflict

Tests added:

- API request-id and ordered-event assertions in `apps/api/src/server.test.ts` and `apps/api/src/server.testing-guide.test.ts`
- DB audit-context, replay-order, concurrent-append, and risk-payload coverage in `packages/db/src/index.test.ts`

### Phase 83: Abuse, chaos, and failure-mode testing

Status: in progress

What changed:

- event-stream concurrency now has direct retry and ordering coverage instead of relying only on single-writer assumptions
- replay-order assertions now protect terminal and job history consumers from out-of-order regressions in the covered paths
- `/v1/realtime` now authorizes each subscription target before replaying entity events instead of trusting any authenticated socket to subscribe blindly
- realtime sockets now reject invalid cursors, bound subscription fan-out per connection, and replay the missing backlog immediately on subscribe so reconnect behavior is explicit and test-backed
- multi-socket reconnect coverage now proves the same terminal backlog can be replayed cleanly across several reconnecting sockets for one session instead of only the single-socket happy path
- repeated policy-blocked command attempts now merge into one active risk event with occurrence counts instead of creating an operator-noise storm
- command output streaming now clamps after 200 emitted lines per job and records suppression state in the job payload so terminal history stays durable without unlimited event fan-out

Edge cases found:

- reconnect storms are now narrowed by per-socket subscription limits, cursor validation, and multi-socket replay coverage, but worker restarts mid-task and output floods still do not have a broad chaos harness
- blocked-command loops are now aggregated, but provider failure fan-out and higher-volume reconnect abuse remain only partially covered

Deferred:

- broader reconnect-storm saturation coverage beyond the current four-socket replay proof
- worker/sandbox restart chaos drills beyond the targeted existing tests
- byte-level output flood and duplicate-submit abuse suites

Tests added:

- concurrent append and ordered replay coverage in `packages/db/src/index.test.ts`
- route-level event ordering assertions in `apps/api/src/server.testing-guide.test.ts`
- websocket subscription authorization, cursor replay, multi-socket backlog replay, and subscription-cap coverage in `apps/api/src/server.realtime.test.ts`
- risk-event aggregation coverage in `packages/db/src/index.test.ts` and `apps/api/src/server.test.ts`
- output suppression coverage in `packages/execution/src/index.test.ts` and `packages/orchestrator/src/index.test.ts`

### Phase 84: Runtime and screen-contract cleanup

Status: in progress

What changed:

- runtime event contracts now expose a shared `auditContext` envelope instead of spreading correlation data across ad hoc payload conventions
- risk events now preserve structured payloads so the risk register keeps truthful request and policy context
- public job responses now project a narrower `ApiJob` payload contract instead of leaking queue, prompt, usage, and execution-policy internals through job-bearing routes
- terminal/job event feeds now project curated payload shapes for public consumers instead of passing raw runtime payloads straight through to screens
- workspace admins now have a bounded `/v1/admin/workspaces/:id/audit-events` route for filtered event reconstruction across jobs, chats, terminals, and notifications

Edge cases found:

- the contract is cleaner, but screen-level consumers still mostly treat event payloads as raw backend shapes rather than a curated operator model
- risk events remain a separate register instead of being merged into the workspace audit timeline
- noisy `run.log`, `terminal.output`, and `chat.delta` events are still exposed as discrete entries instead of a collapsed operator view

Deferred:

- higher-level operator aggregation that merges stream events and risk events
- further cleanup of screen-facing runtime summaries
- noise suppression and grouping for line-heavy operator timelines

Tests added:

- API contract assertions for terminal command, chat, build, and job responses no longer leaking audit or execution internals in `apps/api/src/server.test.ts`
- launch/runtime contract assertions for projected job payloads and sanitized event feeds in `apps/api/src/server.launch.test.ts` and `apps/api/src/server.testing-guide.test.ts`
- mobile helper coverage for projected remote execution capability truth in `apps/mobile/src/lib/jobs.test.ts`
- DB ordering coverage now relies on deterministic newest-first risk-event behavior in `packages/db/src/index.test.ts`

### Phase 85: Production-leaning closure audit

Status: in progress

What changed:

- re-audited the repo against phases 76 through 85 instead of assuming the earlier prompt was fully complete
- updated the closure matrix so build/deploy, project-aware runtime, budgeting, and observability are labeled by current truth rather than plan intent

Edge cases found:

- the repo is materially safer and more attributable than before, but still not finished on operator tooling or chaos coverage
- execution isolation remains the highest-risk blocker because managed isolation is still not the safe default posture

Deferred:

- final end-of-cycle closure summary after the remaining chaos and operator-tooling work lands
