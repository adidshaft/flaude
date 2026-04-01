# Closure Program Progress

## Phases 20-29

Status: completed with explicit narrowed items

### Completed

- audited terminal session routes, persistence, and replay behavior in `apps/api/src/server.ts`, `packages/db/src/index.ts`, and `packages/orchestrator/src/index.ts`
- audited execution and sandbox truth in `packages/security/src/index.ts`, `packages/execution/src/index.ts`, `apps/sandbox/src/service.ts`, and `apps/mobile/src/lib/execution-posture.ts`
- audited usage and pricing paths in `packages/runtime/src/index.ts`, `apps/api/src/server.ts`, `packages/orchestrator/src/index.ts`, and `apps/mobile/src/lib/usage.ts`
- audited build/deploy behavior in `packages/execution/src/index.ts`, `packages/orchestrator/src/index.ts`, and project mobile surfaces
- audited provider/runtime truth surfaces in `packages/runtime/src/index.ts`, `packages/contracts/src/index.ts`, and `apps/mobile/src/lib/provider-readiness.ts`
- created the first closure docs:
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
- fully unified pricing and usage math around a shared versioned registry in `packages/runtime/src/index.ts`
  - chat preflight, runtime settlement, build/deploy estimates, and terminal estimates now carry `pricingVersion`, `meterKind`, and `billingBasis`
  - budget thresholds now use the same forecast math as the usage dashboard
  - reversed estimates no longer inflate daily summary totals
- narrowed build/deploy truth to match the real pipeline
  - `build` and `deploy` now fail closed for missing projects
  - `cloud-service` and `mobile-app` projects now receive `project_type_unsupported`
  - mobile surfaces now say `preview unsupported` or `legacy preview` instead of implying website-style readiness
- hardened terminal-session overlap handling
  - session reservation is now durable in `packages/db/src/index.ts`
  - concurrent command submits to one tab now result in one accepted command and one `terminal_session_busy` response
  - terminal capability docs now match the enforced one-command-per-tab posture
- closed the provider truth presentation gap on mobile
  - `apps/mobile/src/lib/provider-readiness.ts` now exports reusable capability, context-window, billing, and readiness helpers
  - Chat now shows capability pills and billing posture for the selected model
  - More now shows capability pills for each provider row instead of only rollout and request path
- closed the mobile release-posture ambiguity
  - `apps/mobile/src/lib/release-posture.ts` now centralizes the companion-only, web/admin billing posture
  - More now exposes that posture directly so the app does not imply unsupported in-app upgrade flows
- tightened device and RC documentation from actual verification
  - `docs/DEVICE_SUPPORT.md` now includes exported bundle-size evidence from the green build
  - `docs/RC_READINESS.md` now records what is ready, what is gated, and what remains blocked external
  - `docs/HARD_LIMITATIONS_STATUS.md` now reconciles closure type with actual verification status

### Main Findings

1. Terminal durability is real and overlap enforcement is now stronger.
   - Sessions, replay, idempotent command submission, and multi-tab reopening already exist.
   - One-command-per-tab is now enforced by the durable terminal session record, not only by a pre-submit read.
   - The remaining gap is PTY and stdin support, not whether session semantics exist.

2. Execution isolation is still the sharpest truth gap.
   - The repo already documents that execution is not managed microVM isolation.
   - The current local-process command allowlist is still too broad for that claim set.
   - Mobile posture copy overstates remote-sandbox truth when `executorKind=local_process`.

3. Pricing is now the strongest fully-closed trust area in this cycle.
   - Chat, runs, build, deploy, and dashboard math now flow through one versioned pricing registry.
   - The main remaining risk is future regression, not split logic that still exists in the repo today.

4. Build/deploy language and gating are now aligned to the actual artifact pipeline.
   - The code is still static-preview and deploy-artifact oriented.
   - Non-website projects are now explicitly gated instead of being allowed into a misleading partial path.

5. Provider metadata is richer than the current glanceable UX.
   - Capability, rollout, credential, request-path, and billing posture already exist in schema.
   - The closure need is to make those differences unavoidable but still calm in UI.

## Remaining Blockers

- no managed microVM executor is present in this repo today, so isolation closure is expected to be `narrowed` rather than fully closed unless a real vendor adapter can be integrated cleanly
- physical-device performance evidence is still limited, so device support closure is expected to be conservative
