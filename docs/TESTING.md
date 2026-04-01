# Testing

## Automated Gates

Run from `/Users/amanpandey/projects/flaude`:

```bash
pnpm typecheck
pnpm test
pnpm build
```

## Backend Hardening Focus

This cycle shifts the testing emphasis from mobile UX polish toward backend truth, runtime durability, and failure handling.

New regression priorities:

- execution policy enforcement and fail-closed behavior
- adapter-versus-executor truth
- terminal session lifecycle, replay ordering, duplicate submission, cancel, and reconnect behavior
- project-aware runtime attribution and working-directory truth
- build/deploy project-type routing and unsupported-path handling
- budget enforcement, reversal, retry, and settlement behavior under concurrency
- observability and audit-event coverage for failures, policy denials, and runtime-path decisions
- monetization coverage for plans, entitlements, credit-balance enforcement, and billing-state UI truth

Current frontend gap:

- `apps/mobile` is still relying on Vitest helper coverage only; there is not yet a React Native rendered screen-test harness protecting route-level open/close/restore behavior
- until that harness exists, any stateful mobile interaction change should prefer extracting more pure helpers and documenting the remaining route-risk explicitly

Current automated posture:

- compose summary helpers cover focus/expand thresholds, lane context labels, and draft-length summaries
- transcript helpers cover file/action extraction, command extraction, diff detection, result highlights, and plain-prose fallback
- draft-store helpers cover thread-local model/mode persistence, empty-text draft restores, and project draft sanitization
- project-detail helpers cover project-root, selected-path, and command-focus truth without claiming a persistent shell cwd

## Backend Hardening Coverage

The current backend evidence already covers important pieces of the runtime model, but it is not yet a full production-hardening suite.

### Current backend coverage

- `packages/security/src/index.test.ts`
  command classification
  budget checks
  signed internal request validation
- `packages/execution/src/index.test.ts`
  workspace path escape rejection
  local execution manifests and cleanup
  local output flood truncation by byte budget
  managed-adapter fail-closed behavior
  managed-vendor polling, resume, cancel retry, and input forwarding
  build/deploy artifact manifest generation
- `apps/sandbox/src/service.test.ts`
  signed request enforcement
  durable execution poll state
  queued early input
  sandbox restart recovery
  managed-executor gating on Vercel Sandbox configuration
- `apps/api/src/server.test.ts`
  durable terminal session behavior
  one-active-command enforcement
  concurrent same-key terminal-submit reuse for job and usage reservation
  shutdown drain
  concurrent same-key chat-message reuse for job and usage reservation
  idempotency mismatch rejection for changed request bodies
  local interpreter blocking
  repeated blocked-command aggregation
  request-id surfacing on blocked-policy responses
  usage-entry-to-job attribution and unsupported project-type routing
- `apps/api/src/server.realtime.test.ts`
  realtime subscription authorization
  cursor-based replay after reconnect
  multi-socket terminal backlog replay after reconnect
  per-socket subscription bounds and invalid-cursor rejection
- `apps/api/src/server.testing-guide.test.ts`
  route-level event ordering and replay assertions
- `packages/orchestrator/src/index.test.ts`
  execution policy threading
  build artifact lifecycle events
  remote execution journal handling
  output suppression on noisy command streams
- `packages/db/src/index.test.ts`
  leased job reclaim
  stale lease protection
  idempotency claim/release and mismatch handling
  remote execution journal monotonicity
  event audit-context round-tripping
  replay ordering
  concurrent append retry coverage
  risk-event payload persistence
  risk-event aggregation and newest-first active sorting

### Backend hardening gaps for this cycle

- execution policy escape attempts beyond current command-pattern coverage
- duplicate settlement races under failure or retry beyond the current same-key route collapse coverage
- event sequencing under heavier concurrent writer pressure than the current retry-backed tests cover
- reconnect-storm and replay-storm behavior beyond the current multi-socket backlog replay proof
- cancellation races across API, worker, DB lease, and sandbox service
- output flood and log truncation behavior at scale beyond the current suppression/truncation guards
- operator-facing observability and audit-event expectations above the current request-scoped envelope

### Required tests for phases 77 through 85

- execution policy tests
- interpreter escape tests
- blocked-command abuse tests
- session lifecycle tests
- replay ordering tests
- duplicate-submit tests
- cancel/reconnect tests
- project-runtime attribution tests
- root/path attribution tests
- project-type routing tests
- unsupported build/deploy path tests
- budget race tests
- retry/reversal tests
- concurrent runtime cost tests
- audit event tests
- chaos-style failure tests where practical

Backend posture to expand in this cycle:

- `packages/security` policy classification and blocked-command coverage
- `packages/execution` local-versus-managed runtime tests, cancel behavior, and manifest truth
- `apps/sandbox` remote execution restart/input/cleanup coverage
- `packages/db` job lease, remote-execution journal, idempotency, and usage-ledger race coverage
- `packages/orchestrator` command/build/deploy lifecycle and failure-path coverage
- `apps/api` route-level contract tests for runs, terminal commands, cancel/input flows, budgets, and unsupported build/deploy paths

New backend assertions added in this pass should keep covering:

- quota forecasting with `settled actual + pending estimate` math instead of `max(estimated, settled)` shortcuts
- usage-ledger attribution from estimate creation through job enqueue and final settlement
- terminal-state settlement monotonicity so late retries cannot overwrite a prior settled or reversed outcome
- request-scoped audit context and policy metadata surviving API, worker, DB, and risk-event paths
- event replay ordering and concurrent append retry behavior staying monotonic for covered entities
- public API job/event contracts staying sanitized so screens do not regress back to raw backend payload leakage
- admin workspace audit-event filters staying bounded, correctly scoped, and operator-readable

## Monetization Coverage

This cycle adds a commercial-operability layer on top of the existing pricing and usage ledger. The minimum automated coverage target is:

- plan catalog and entitlement resolution
- BYOK versus platform-managed live-path gating
- workspace credit balance enforcement
- billing-status hard stops
- admin plan and credit adjustment flows
- mobile billing and usage posture helpers
- operator validation for low-credit warning versus managed-credit balance
- workspace billing audit-event emission and filtering

Manual checks should confirm:

- the app never implies in-app purchase
- plan and credit posture read the same in `More` and `Usage`
- BYOK wording stays distinct from managed usage wording
- limit and upgrade messaging points users to admin or web flows instead of nonexistent in-app checkout
- blank operator inputs never silently zero out credits, budgets, or token caps
- low-credit warnings cannot be saved above the managed-credit balance on managed-credit plans
- `past_due`, `restricted`, and `suspended` copy stays distinct across admin and mobile surfaces
- launch-stage and upgrade-path labels stay visible on mobile when billing data is present
- mobile billing notices explain both consequence and next allowed action without implying checkout in the app

## Regression Focus

This cycle should bias toward helper coverage for new truth models plus UI-state coverage where the interaction becomes more coupled or easier to regress.

### Home

- return-to-work hierarchy makes the most relevant action obvious
- section collapse defaults and persisted collapse state remain consistent
- empty/loading/error states stay compact and calm
- blocked, failed, queued, active, and completed work classification stays accurate

### Chat

- project-grouped thread navigation remains stable under large sets
- current thread restoration remains correct after refresh or context change
- per-thread provider/model switching restores correctly when changing threads
- per-thread `Planning` and `Fast` modes restore correctly after draft restore and app resume
- linked CLI and deployment actions route to the right destination
- multi-linked CLI session selection does not jump arbitrarily
- add-context options stay truthful:
  mentions/workflow insertion works
  media stays clearly gated while unsupported
- focused/full-screen compose preserves draft text, provider/model, conversation mode, and add-context entry points
- closing focused compose never discards the draft
- structured assistant replies distinguish prose from coding-work artifacts where truthful data exists
- fallback assistant rendering stays plain and readable when structure is unavailable

### Project Detail

- project-root and working-directory language stays truthful
- root-relative file paths remain obvious when browsing and editing
- recent-file and current-file context stays aligned after file switching
- local file drafts survive refresh and do not get overwritten by server content
- related chat/CLI/build actions keep the same project context

### Cross-Surface Workflow

- Chat to CLI transitions preserve project and linked-session truth
- Project to Chat and Project to CLI actions preserve the intended project anchor
- deep links and restore helpers do not silently swap project, thread, or terminal context
- compatibility routes still resolve to the canonical visible shell without duplicating tabs
- terminal restore helpers keep `jobId` / `terminalSessionId` precedence deterministic even when session lists load after the route params

### CLI

- active session selection remains stable through refresh and deep links
- create/resume/reopen/archive flows stay truthful and distinct
- command composer busy and disabled states prevent duplicate anxiety
- history reuse and recent-session access remain correct

### More

- visible quick actions remain `Usage`, `Account`, and role-aware `Control Center`
- unauthorized users do not see operator-only affordances
- quick-action copy does not imply in-app billing or unsupported admin actions

### Resilience

- workspace-scoped collapse, thread, and terminal selections survive app resume
- reconnect and stale-query refresh preserve the last useful context
- duplicate taps and duplicate notification/deep-link opens do not stack broken state
- missing or partial data does not break structured chat rendering or project-root summaries

### Heavy Workspace

- Home, Chat, and CLI remain scannable with many projects, threads, sessions, and jobs
- high-volume screens do not regress into excessive vertical fatigue
- project-root / working-directory labels still make sense when hopping between project detail, chat, and terminal
- richer chat artifact rendering does not make the first screenful feel crowded or card-heavy

## Manual Mobile Pass

Verify these flows on a phone-sized screen:

1. Open app to `Home` and identify the next likely action in a few seconds.
2. Continue a recent thread from `Home`.
3. Switch projects and threads quickly from `Chat`.
4. Change the chat model for one thread, switch threads, and confirm the original thread restores its own model.
5. Change `Planning` / `Fast` for one thread, switch threads, and confirm the original thread restores its own mode.
6. Use `Add context` and confirm only truthful options are actionable.
7. Jump from `Chat` into a linked CLI session, including a thread with multiple linked sessions.
8. Start a new terminal tab from `CLI`.
9. Resume, rename, archive, and reopen CLI sessions without losing clarity.
10. Open `Usage`, `Account`, and `Control Center` from `More` with the correct role-aware visibility.
11. Reopen the app after backgrounding and confirm Home, Chat, and CLI restore useful prior context.
12. Start a longer chat turn and confirm the compose experience can expand without losing the visible context row, control state, or exit path.
13. Close focused compose and confirm the full draft is still present in the compact composer.
14. Change model and mode in one thread, open focused compose, close it, and confirm those controls still match the thread.
15. Review a structured assistant response and confirm any file references, commands, or work summaries are tied to visible project/job/session truth instead of implied hidden work.
16. Open a project, jump to terminal, then return to chat and confirm the project-root / working-directory story still feels like one shared context.
17. Deep-link into chat, project, and CLI routes and confirm the restored context still matches the visible project, thread, and session selection.
18. Verify that denser rendering still leaves the first screenful calm and readable.

## Truth Checks

- CLI never implies unrestricted PTY, cursor control, or remote-desktop behavior.
- execution posture must distinguish local fallback, remote service with local executor, and isolated sandbox.
- deny-all or allowlisted egress claims must only be strong when the active executor can actually enforce them.
- line input must stay explicitly limited and never imply general interactive stdin.
- Empty states always explain the next truthful action.
- Deployment/build entry points do not promise unsupported project behavior.
- More does not leak operator-only controls to non-operators.
- Chat mode copy never claims provider-native reasoning controls when the backend is only applying prompt/runtime bias.
- Model metadata in Chat stays qualitative and compact instead of pretending to show exact per-turn billing.
- Fullscreen compose copy never hides the context row, control state, or exit affordance.
- Structured assistant summaries never imply file or work ownership outside the active project.
- Project root and command-focus language never drift into fake mutable cwd claims.
