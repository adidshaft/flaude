# Closure Program Progress

## Phases 20-29

Status: completed with explicit narrowed items

### Completed

- audited terminal session routes, persistence, replay behavior, and command-reservation semantics in `apps/api/src/server.ts`, `packages/db/src/index.ts`, and `packages/orchestrator/src/index.ts`
- audited execution and sandbox truth in `packages/security/src/index.ts`, `packages/execution/src/index.ts`, `apps/sandbox/src/service.ts`, and `apps/mobile/src/lib/execution-posture.ts`
- audited usage and pricing paths in `packages/runtime/src/index.ts`, `apps/api/src/server.ts`, `packages/orchestrator/src/index.ts`, and `apps/mobile/src/lib/usage.ts`
- audited build/deploy behavior in `packages/execution/src/index.ts`, `packages/orchestrator/src/index.ts`, and project mobile surfaces
- audited provider/runtime truth surfaces in `packages/runtime/src/index.ts`, `packages/contracts/src/index.ts`, and `apps/mobile/src/lib/provider-readiness.ts`
- created and then reconciled the closure docs:
  - `docs/HARD_LIMITATIONS_STATUS.md`
  - `docs/CLOSURE_PROGRAM_PLAN.md`
  - `docs/CAPABILITY_MATRIX.md`
  - `docs/RELEASE_POSTURE.md`
  - `docs/PRICING_AND_LEDGER_MODEL.md`
  - `docs/TERMINAL_PROTOCOL.md`
  - `docs/SANDBOX_TRUTH_MODEL.md`
- narrowed execution policy for the local executor:
  - blocked `node`, `python`, `python3`, `sh`, `npm`, and `pnpm`
  - narrowed `git` to read-only subcommands
  - fixed mobile execution-posture labels so `remote sandbox` is reserved for true managed executors
- integrated a real managed-executor path in the sandbox service:
  - `apps/sandbox/src/service.ts` now uses Vercel Sandbox when explicit credentials are configured
  - the sandbox service fails closed instead of pretending managed isolation exists when that configuration is missing
  - managed-executor tests now prove that stdin remains unsupported on that path
- hardened terminal capability truth:
  - durable terminal tabs remain one-command-per-tab
  - `apps/api/src/server.ts` now exposes `POST /v1/jobs/:id/input`
  - line-based post-spawn input now works only for supported remote-service jobs using the local child-process executor
  - mobile terminal copy now labels that path as `line input on supported tabs` instead of implying general stdin support
- fully unified pricing and usage math around a shared versioned registry in `packages/runtime/src/index.ts`
  - chat preflight, runtime settlement, build/deploy estimates, and terminal estimates now carry `pricingVersion`, `meterKind`, and `billingBasis`
  - budget thresholds now use the same forecast math as the usage dashboard
  - reversed estimates no longer inflate daily summary totals
- expanded build/deploy truth to match the real artifact pipeline
  - website projects keep preview/deploy artifact flows
  - `cloud-service` projects now support source-package build and deploy artifacts
  - `mobile-app` projects remain fail-closed
  - mobile surfaces now distinguish package flows from preview flows instead of flattening them into website-only or unsupported
- closed the provider truth presentation gap on mobile
  - `apps/mobile/src/lib/provider-readiness.ts` now exports reusable capability, context-window, billing, and readiness helpers
  - Chat now shows capability pills and billing posture for the selected model
  - More now shows capability pills for each provider row instead of only rollout and request path
- closed the mobile release-posture ambiguity
  - `apps/mobile/src/lib/release-posture.ts` now centralizes the companion-only, web/admin billing posture
  - More now exposes that posture directly so the app does not imply unsupported in-app upgrade flows
- regrouped More so duplicated surfaces and duplicated controls stop competing with top-level tabs
  - `Projects` and `Usage` no longer reappear inside More
  - Activity, workspace, providers, device state, and security now each have a single grouped lane
  - theme switching lives only once under the top-level Appearance control
- tightened failure-mode handling and RC documentation from actual verification
  - `packages/execution/src/index.ts` now fails closed when asynchronous cancel checks throw during local execution polling
  - `docs/DEVICE_SUPPORT.md` now includes bundle-size evidence, startup-budget context, and degraded-device guidance
  - `docs/RC_READINESS.md` now records what is ready, what is gated, and what remains blocked external
  - `docs/HARD_LIMITATIONS_STATUS.md` now reconciles closure type with actual verification status

### Main Findings

1. Terminal durability is real and overlap enforcement is strong.
   - Sessions, replay, idempotent command submission, and multi-tab reopening already exist.
   - One-command-per-tab is enforced by the durable terminal session record, not only by a pre-submit read.
   - The remaining gap is PTY behavior and universal stdin support, not whether session semantics exist.

2. Execution isolation is still the sharpest truth gap, but it is narrower than before.
   - The repo now has a real managed-isolated path.
   - The default safe assumption is still local-process execution unless the managed path is explicitly configured.
   - UI and docs now distinguish remote service boundary from executor boundary.

3. Pricing remains the strongest fully closed trust area in this cycle.
   - Chat, runs, build, deploy, and dashboard math now flow through one versioned pricing registry.
   - The main remaining risk is future regression, not split logic that still exists in the repo today.

4. Build/deploy truth now matches the actual artifact pipeline more closely.
   - Website preview/deploy flows remain real.
   - Cloud-service packaging is now real, but it is still packaging, not broad runtime deployment.
   - Mobile-app build/deploy remains unsupported and fail-closed.

5. Provider metadata is now visible enough to be trustworthy in-product.
   - Capability, rollout, credential, request-path, and billing posture already existed in schema.
   - The closure work made those differences unavoidable without turning the UI into an operator dump.

## Remaining Blockers

- managed isolation is still credential-gated and not the default safe assumption in every environment
- physical-device performance evidence is still limited, so device support remains intentionally conservative
- chaos coverage is stronger than before, but still not exhaustive across all reconnect, outage, and abuse scenarios

## Follow-On Mobile Coherence Track

Status: first implementation pass completed with remaining device-level QA

### Focus Areas

- Chat should support a more immersive compose posture for longer turns without losing the current thread, project, or provider context.
- Assistant responses should be rendered as structured output where the product can safely separate prose, file references, and work summaries.
- Project detail and terminal-linked surfaces should expose a clearer project-root / working-directory truth model.
- Chat, project, and CLI transitions should restore the same workspace-scoped context instead of leaving continuity to chance.

### Landed So Far

- added explicit mobile truth docs for rendering, project-root / workdir language, and production-safe push checks:
  - `docs/MOBILE_RENDERING_AND_WORKDIR_MODEL.md`
  - `docs/PRODUCTION_PUSH_CHECKLIST.md`
- linked those docs from `README.md` so the current mobile truth model is easier to find during implementation and review
- started the continuity pass by routing Home and notification jumps through restorable chat / terminal href helpers that preserve project scope where the backend already knows it
- tightened the tab-shell compatibility path so the legacy `runs` route still resolves to the canonical CLI tab without rendering duplicate visible tabs
- landed a first full-screen compose pass in Chat:
  - the compact dock can now expand into a focused compose surface
  - the expanded composer keeps the current lane, project, model, and mode visible with an explicit exit path
- landed structured assistant transcript rendering:
  - assistant replies now split paragraphs, lists, code blocks, section titles, and detected file references into clearer blocks instead of a single dense bubble
  - added transcript parsing coverage in `apps/mobile/src/lib/chat-transcript.test.ts`
- landed a clearer project-root / workdir truth pass:
  - project detail and projects now explain the durable project root and the current file/directory anchor
  - CLI now says project targeting scopes commands without pretending a shell cwd persists between runs
- tightened cross-surface continuity:
  - project and CLI jumps into Chat now preserve project and active-job context when that truth already exists
  - Chat jumps into CLI now preserve the selected project scope when no linked session exists yet

### Why This Is Still A Truth Exercise

- The mobile app is already durable enough to restore context, but the docs and UX still need to keep the distinction clear between a selected project, a file root, and a terminal working directory.
- The next pass is about reducing friction and ambiguity, not widening backend capability claims.

### New Edge Areas To Watch

- composer expansion should never hide the exit path, context chips, or draft recovery
- structured assistant blocks should never imply file/work ownership beyond the active project
- cross-surface restore should never silently swap the selected project or terminal tab
- compatibility aliases must not duplicate visible shell affordances while still restoring the correct focused tab
- transcript parsing should stay resilient when providers return plain prose without headings or code fences
