# Hard Limitations Status

This document is the closure matrix for phases 20-29.

Method:

- verify code before docs
- verify tests before trusting code paths
- verify architecture before trusting test coverage
- treat UI wording as a product claim that must match backend enforcement

The table below reflects the repo state after the closure-program changes landed and passed `pnpm typecheck`, `pnpm test`, and `pnpm build` on 2026-04-01.

| Limitation | Current state in code | Current state in UI/docs | Real risk | Target state | Closure type | Owner | Phase | Verification status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Execution isolation truth gap | `packages/security/src/index.ts` now blocks interpreter, shell, and package-manager commands on the local-process executor path and narrows `git` to read-only subcommands. `packages/execution/src/index.ts` still uses local-process execution without OS-level outbound isolation, and `apps/sandbox/src/service.ts` can still sit behind a remote service boundary while reporting `executorKind=local_process`. | `apps/mobile/src/lib/execution-posture.ts`, `docs/LAUNCH_CONSTRAINTS.md`, and `docs/SANDBOX_TRUTH_MODEL.md` now distinguish local fallback, remote service with local executor, and true managed isolation. | Users can still over-trust a remote service boundary if operators forget that the executor is local-process. Strong egress guarantees remain unavailable on the narrowed path. | Keep failing closed on risky classes, reserve strong isolation claims for `executorKind=managed_vendor`, and treat allowlisted egress as blocked until an executor truly enforces it. | narrowed | `packages/security`, `packages/execution`, `apps/mobile/src/lib/execution-posture.ts`, `docs/SANDBOX_TRUTH_MODEL.md` | 22 | targeted_tests_passed |
| Terminal capability gap | `apps/api/src/server.ts` and `packages/db/src/index.ts` now reserve terminal sessions durably before command acceptance, so one active command per tab is enforced at the session record instead of by a stale read alone. `packages/orchestrator/src/index.ts` continues to append replay-safe terminal events and clear the active pointer on completion. There is still no PTY and no post-spawn stdin channel. | `apps/mobile/app/(tabs)/runs.tsx` and `docs/TERMINAL_PROTOCOL.md` now expose explicit capability labels such as `Persistent session`, `One active command per tab`, and `stdin unsupported`. | Users may still expect PTY semantics, interactive prompts, or desktop-shell signal behavior if they ignore the capability labels. | Keep durable session semantics, keep overlap prevention at the durable session layer, and continue to document non-PTY limits instead of implying shell parity. | narrowed | `apps/api`, `packages/db`, `apps/mobile/app/(tabs)/runs.tsx`, `docs/TERMINAL_PROTOCOL.md` | 21 | targeted_tests_passed |
| Usage, budget, and pricing inconsistency | `packages/runtime/src/index.ts` now exports a versioned pricing registry (`PRICING_VERSION=2026-04-01`) and shared estimate/settlement helpers for chat, terminal, build, and deploy. `apps/api/src/server.ts`, `packages/orchestrator/src/index.ts`, and `packages/db/src/index.ts` all use the same pricing metadata and forecast math. | `apps/mobile/src/lib/usage.ts`, chat preflight, and usage views now read the same estimated-vs-settled story the backend enforces. | Residual risk is mostly future regression, not a current split-brain pricing path. | Keep every new usage entry on the versioned registry and reject future ad hoc pricing math. | fully_closed | `packages/runtime`, `apps/api`, `packages/orchestrator`, `packages/db`, `apps/mobile/src/lib/usage.ts` | 23 | targeted_tests_passed |
| Build/deploy reality gap | `packages/execution/src/index.ts` still only builds static preview artifacts and deploy copies around `index.html`, but `apps/api/src/server.ts` now hard-gates `build` and `deploy` to `website` projects and returns `project_type_unsupported` for `cloud-service` and `mobile-app`. | Mobile project, home, chat, terminal, and more surfaces now show website-vs-unsupported artifact posture explicitly instead of saying unsupported projects are merely `preview not ready`. | Users could still over-generalize from the existence of a deploy button elsewhere in docs or operator talk if the website-only matrix is ignored. | Keep the website-only gate until broader packaging truly exists, and surface the support matrix everywhere build/deploy posture is shown. | narrowed | `packages/execution`, `apps/api`, `apps/mobile`, `docs/CAPABILITY_MATRIX.md` | 24 | targeted_tests_passed |
| Provider/runtime truth gap | `packages/runtime/src/index.ts` and `packages/contracts/src/index.ts` already carry capability profiles, readiness reasons, rollout posture, credential source, request path, and live-callable state. `apps/mobile/src/lib/provider-readiness.ts` now turns those into reusable capability, context-window, billing, and readiness labels consumed by Chat and More. | `apps/mobile/app/(tabs)/chat.tsx`, `apps/mobile/app/(tabs)/more.tsx`, and `docs/CAPABILITY_MATRIX.md` now show capability pills, request path, rollout posture, and billing posture instead of flattening providers into one generic ready state. | Residual risk is future copy drift, not a current missing-truth gap in the catalog or main mobile surfaces. | Keep capability differences first-class in picker and status surfaces, and align runtime behavior with visible labels. | fully_closed | `packages/runtime`, `apps/mobile/src/lib/provider-readiness.ts`, `apps/mobile/app/(tabs)/chat.tsx`, `apps/mobile/app/(tabs)/more.tsx` | 25 | targeted_tests_passed |
| App-store, billing, and launch posture uncertainty | The repo assumes workspace budgets, admin gating, and billing outside the app. There is no in-app purchase or entitlement purchase flow, and `apps/mobile/src/lib/release-posture.ts` now centralizes that copy for the mobile shell. | `docs/RELEASE_POSTURE.md`, `docs/LAUNCH_CONSTRAINTS.md`, `docs/PRODUCT_SPEC.md`, and the More screen now say the same thing: operator-gated beta companion, web/admin billing, no in-app upgrades. | Residual risk is organizational drift, not contradictory product copy in the repo. | Declare a single release mode, keep billing outside the mobile app, and gate any unsupported entitlement language or consumer-upgrade assumptions. | fully_closed | `docs/RELEASE_POSTURE.md`, `docs/LAUNCH_CONSTRAINTS.md`, `apps/mobile/src/lib/release-posture.ts`, `apps/mobile/app/(tabs)/more.tsx` | 26 | targeted_tests_passed |
| Device support and performance uncertainty | `apps/mobile/src/lib/startup-metrics.ts` provides startup timing evidence, the repo has reconnect/perf-oriented tests, and `pnpm build` now gives a concrete exported bundle-size baseline. There is still no broad physical-device benchmark matrix. | `docs/DEVICE_SUPPORT.md` is now honest and conservative, with explicit bundle-size evidence and degraded-device caveats, but it still stops short of physical-device certification. | The team can still overstate support on low-memory or weak-network devices if they treat simulator evidence as certification. | Keep the support envelope conservative, tie it to actual repo/runtime evidence, and document degraded-but-supported classes and manual checks. | narrowed | `apps/mobile`, `docs/DEVICE_SUPPORT.md`, `TESTING.md` | 27 | repo_evidence_documented |
| Release-quality safety and observability gap | There is strong coverage for auth, terminal sessions, provider readiness, usage, restart recovery, and launch posture. `docs/RC_READINESS.md` now consolidates what is ready, what is gated, and what remains externally blocked. Adversarial coverage is still not exhaustive. | RC truth is now explicit in docs instead of scattered, but some failure modes still rely on operator process and manual QA rather than dedicated automated chaos suites. | Failures during reconnect storms, provider outages, or repeated blocked commands can still degrade into operator toil faster than desired. | Add more chaos and abuse tests over time, but keep the current RC posture explicit and gated. | narrowed | `apps/api`, `packages/execution`, `apps/sandbox`, `docs/RC_READINESS.md` | 28-29 | narrowed_with_rc_report |

## Audit Notes

### Already strong

- Durable terminal session objects exist in the data model and API.
- Provider readiness metadata is now surfaced clearly in Chat and More with capability, rollout, request-path, and billing posture.
- Launch docs and the More screen now agree on the operator-gated beta companion posture with web/admin billing only.
- Usage views and budget enforcement now share one pricing story and versioned registry.

### Still too ambiguous

- `remote sandbox` language can still be over-trusted if operators forget that the active executor is local-process.
- `project.type` is still broader than the current website-only build/deploy implementation, even though the unsupported types now fail closed.
- Device support remains conservative because physical-device evidence is still thinner than simulator and CI evidence.
- Release-candidate coverage is strong for core flows but still not exhaustive for every chaos and abuse scenario.

## Closure Standard

No limitation should exit phases 20-29 as a vague known issue if it can be:

- narrowed through code changes
- gated through capability checks
- relabeled through honest UI copy
- operationalized through docs and operator runbooks
