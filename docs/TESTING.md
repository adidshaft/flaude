# Testing

## Automated Gates

Run from `/Users/amanpandey/projects/flaude`:

```bash
pnpm typecheck
pnpm test
pnpm build
```

## Interaction Reliability Focus

This cycle shifts the testing emphasis from broad hardening to interaction correctness, recovery, and confidence on real mobile surfaces.

New regression priorities:

- rendered mobile stability under the real Expo and React Native test environment contract
- rendered mobile confidence for sign-in, Home, Chat, CLI, Usage, and blocked states
- keyboard dismissal and focus release across Sign-in, Chat, CLI, Projects, and More
- modal and sheet dismissal predictability
- project/detail back navigation and route recovery
- visible edit and rename affordances behaving truthfully
- failed-action next-step clarity
- narrow-device and dense-state behavior
- focused compose and restore/reconnect continuity
- startup and foreground session reconciliation
- realtime auth refresh/reconnect and non-retryable error handling
- duplicate-submit and replay-safe first-turn chat behavior
- compacted chat-context windowing and token-discipline behavior
- calmer trust/copy alignment across onboarding, support, usage, and access states
- support fallback behavior when direct reporting is unavailable on-device
- noisy-beta cleanup in touched auth and support flows

Current automated posture:

- compose summary helpers cover focus/expand thresholds, lane context labels, and draft-length summaries
- transcript helpers cover file/action extraction, command extraction, diff detection, result highlights, and plain-prose fallback
- draft-store helpers cover thread-local model/mode persistence, empty-text draft restores, and project draft sanitization
- auth helpers cover email/password posture, legal links, and auth-method labeling
- AI disclosure helpers cover first-use provider gating, server-backed workspace/provider acknowledgment restore, and provider-aware copy
- project-detail helpers cover project-root, selected-path, and command-focus truth without claiming a persistent shell cwd
- usage helpers cover settled-versus-pending truth, plan posture, and upgrade-path copy
- billing posture helpers cover operator-gated beta, managed-credit posture, and the no-self-serve path in mobile copy
- support helpers cover the prefilled support note and mailto/share draft behavior used by the More support surface
- more-quick-actions helpers cover the support surface alongside usage, account, and control-center visibility
- onboarding and beta-access helpers cover first-run posture, activation messaging, and access-state truth
- rendered screen-tree coverage now exists for sign-in, Home empty/active, access banners, compact/focused compose, first-live-provider disclosure gating, CLI active/resumable, and Usage healthy/warning states
- rendered route coverage now also exercises dense chat transcript/thread scanning, dense CLI session scanning, and the More support fallback path
- the mobile test harness now uses a shared Expo vector-icons stub so shared component tests can import the primitives layer without the package-resolution crash
- current rendered assertions follow the live UI copy: compact compose checks the visible model, mode, and `Full` chip; the CLI workbench checks the selected running tab and empty-output prompt; the sidebar test covers idle and archived counts
- API coverage now includes login/register, session refresh, and in-app account deletion
- API coverage now includes server-backed AI disclosure acknowledgment and cross-device disclosure restore
- session-recovery helpers now cover startup resolve, successful revalidation, auth-clear fallback, and network-degraded fallback
- realtime helpers now cover structured error envelopes, auth-error detection, and refresh-versus-clear recovery decisions
- runtime helpers now cover compacted-history summaries that preserve recent omitted context without resending the whole thread
- API coverage now includes duplicate chat-session creation replay on the same idempotency key
- mobile retry-intent coverage now includes persisted key reuse for CLI suggestion, terminal session creation, command submission, build, and deploy scopes

## Current Coverage

The repository already covers important truth models. The remaining gaps are now more about executing the real-device matrix than about missing launch-truth contracts in code.

### Current backend and mobile coverage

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
- mobile helper tests already cover release posture, provider readiness, usage truth, workspace billing controls, notification routing, and several transcript and project-scope helpers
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
- `packages/runtime/src/index.test.ts`
  compacted history summaries
  conversation-mode window sizing
  runtime prompt assembly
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

### Gaps for this cycle

- physical-device validation still needs to be executed beyond the rendered mobile tree harness using [docs/REAL_DEVICE_VALIDATION.md](/Users/amanpandey/projects/flaude/docs/REAL_DEVICE_VALIDATION.md)
- support flow checks still need to be run against actual device mail clients and share sheets
- interaction-specific coverage still needs to expand around keyboard dismissal, back navigation, modal close paths, and edit/rename flows

### RC closure gaps to keep visible

- screen-level evidence is materially stronger, but it still needs manual real-device execution before store submission
- access-state labels must stay aligned across More, Usage, Chat, and shell-level empty states
- the repo should not imply broad device certification from simulator-only passes
- operator-gated beta posture should stay explicit in every user-facing rollout note
- docs changes alone do not close the QA gap; they only make the gap harder to misread
- compacted context should stay truthful about what was summarized versus what remained in the active prompt window

## Real-Device Matrix

Run this matrix on at least one current iPhone and one current Android device before store submission. Record the device model, OS version, app build, date, and pass/fail notes for each flow, then copy the evidence into [docs/REAL_DEVICE_VALIDATION.md](/Users/amanpandey/projects/flaude/docs/REAL_DEVICE_VALIDATION.md).

- Sign-in: verify invited email/password sign-in, legal links, and account-deletion link rendering.
- Chat: verify first live-provider disclosure, acknowledgment restore after sign-out/sign-in, reconnect after backgrounding, and long-thread scrolling.
- CLI: verify session restore, command retry after a transient network drop, post-spawn input, and tab switching under multiple sessions.
- Projects: verify file draft restore, build trigger, deploy trigger, and preview/download handoff.
- Projects: verify file selection, explicit back path, editor keyboard dismissal, and save failure recovery.
- More: verify sign-out, in-app account deletion confirmation, support share/mail fallback, and provider-disclosure review state.
- More: verify modal close behavior, keyboard dismissal in forms, and truthful fallback when support delivery is unavailable.
- Usage: verify settled versus pending labels, billing posture copy, and no in-app purchase implication.

Evidence expectations:

- Capture one screenshot per surface for the latest build.
- Capture one short screen recording for Chat reconnect and CLI restore.
- Save any device-only failure with the request id or visible job id so operators can trace it.

### Required tests for phases 96 through 105

- onboarding state tests
- first-run navigation tests
- invite and beta-access state tests
- BYOK setup and provider-eligibility tests
- empty-state and first-action routing tests
- support and feedback flow tests
- gated-state and suspension tests
- rendered screen tests where feasible
- activation funnel truth tests
- RC checklist regression tests for launch-posture copy

Remaining posture to expand:

- manual phone passes for dense Chat, More, and restore-heavy routes
- broader wording cleanup outside the touched invited-beta RC surfaces
- operator practice runs using the support note and activation audit trail together

New assertions added in this pass should keep covering:

- activation and beta-gating copy staying truthful across onboarding, More, Usage, and support surfaces
- empty states staying compact while still giving the user a first useful action
- RC and beta docs staying aligned with the actual product posture
- rendered mobile routes staying stable enough that helper-only coverage is not the only evidence
- focused compose and CLI restore-heavy states staying render-safe under the current harness
- dense chat, CLI, and More support states staying render-safe under heavier mobile route conditions
- keyboard escape, modal dismissal, and route recovery staying explicit in touched surfaces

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
- billing posture copy that keeps self-serve purchase paths out of mobile

Manual checks should confirm:

- the app never implies in-app purchase
- plan and credit posture read the same in `More` and `Usage`
- BYOK wording stays distinct from managed usage wording
- limit and upgrade messaging points users to admin or web flows instead of nonexistent in-app checkout
- operator-admin wording stays clear enough that owners do not read the controls as consumer checkout
- blank operator inputs never silently zero out credits, budgets, or token caps
- low-credit warnings cannot be saved above the managed-credit balance on managed-credit plans
- `past_due`, `restricted`, and `suspended` copy stays distinct across admin and mobile surfaces
- launch-stage and upgrade-path labels stay visible on mobile when billing data is present
- mobile billing notices explain both consequence and next allowed action without implying checkout in the app
- beta-access copy does not drift into consumer-launch language
- setup and activation copy explains BYOK without implying free or unlimited usage

## Regression Focus

This cycle should bias toward helper coverage for launch-truth models plus UI-state coverage where the interaction becomes more coupled or easier to regress.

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
- `More` also keeps a lightweight `Support` lane available for beta feedback and issue reporting
- unauthorized users do not see operator-only affordances
- quick-action copy does not imply in-app billing or unsupported admin actions

### Onboarding and Access

- first-run sign-in is short and understandable
- workspace selection is obvious and recoverable
- invite-only, restricted, suspended, and revoked states remain distinct
- BYOK setup explains what it enables and what it does not
- support and feedback entry points stay discoverable from the main shell, especially through `More`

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

### Launch Readiness

- activation funnels still land on a meaningful first action
- RC copy stays aligned with the beta-companion posture
- empty states lead to value rather than dead ends
- beta and restricted states feel intentional, not broken
- screen-level evidence exists for the flows most likely to regress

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
11. Open `Support` from `More` and confirm the prefilled support note is available without exposing secrets.
12. Reopen the app after backgrounding and confirm Home, Chat, and CLI restore useful prior context.
13. Start a longer chat turn and confirm the compose experience can expand without losing the visible context row, control state, or exit path.
14. Close focused compose and confirm the full draft is still present in the compact composer.
15. Change model and mode in one thread, open focused compose, close it, and confirm those controls still match the thread.
16. Review a structured assistant response and confirm any file references, commands, or work summaries are tied to visible project/job/session truth instead of implied hidden work.
17. Open a project, jump to terminal, then return to chat and confirm the project-root / working-directory story still feels like one shared context.
18. Deep-link into chat, project, and CLI routes and confirm the restored context still matches the visible project, thread, and session selection.
19. Verify that denser rendering still leaves the first screenful calm and readable.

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
