# Closure Program Plan

This plan is for phases 20-29 and is intentionally closure-first, not feature-first.

## Principles

- prefer truthful narrowing over fake capability expansion
- fix architectural mismatches before cosmetic polish
- treat UI language as part of the enforcement boundary
- use the same source of truth for runtime behavior, docs, and tests
- leave explicit gates where external dependencies block full closure

## Phase Breakdown

### Phase 20: Reality audit and closure matrix

- compare code, tests, docs, and runtime assumptions
- create the hard-limitations matrix
- define the evidence links for each limitation

### Phase 21: Terminal protocol and session closure

- verify that terminal sessions are first-class durable entities
- make replay, multi-tab, and duplicate-submit semantics explicit
- document the non-PTY capability boundary
- add or tighten protocol and UI tests where replay, reconnect, or interrupt semantics are weak

### Phase 22: Enforced execution isolation closure

- shrink the local-process executable surface
- block interpreter and shell escape paths that contradict the stated posture
- distinguish remote service boundary from true isolated executor boundary
- expose capability posture in the UI and docs

### Phase 23: Pricing, budget, and ledger unification

- create one versioned pricing registry
- route chat preflight, command estimates, build/deploy estimates, settlement metadata, and dashboard math through that registry
- carry pricing version and settlement-source metadata on usage entries

### Phase 24: Build/deploy capability expansion or honest narrowing

- audit what project types can actually produce useful artifacts
- gate unsupported project types
- separate static preview build from deploy artifact semantics in copy and policy
- document the support matrix

### Phase 25: Provider/runtime capability hardening

- keep provider differences first-class in the picker and status surfaces
- surface live-callability, rollout posture, credential path, and cost posture clearly
- align runtime behavior and failover semantics with visible capability labels

### Phase 26: Release posture and billing path closure

- declare the release mode explicitly
- keep mobile billing posture consistent with that release mode
- update launch constraints and app-facing billing language to match

### Phase 27: Device support and performance evidence

- tie support guidance to current evidence in startup, reconnect, and list-loading behavior
- document minimum, recommended, and degraded-but-supported device classes
- keep the support envelope conservative where physical-device data is still thin

### Phase 28: Adversarial, chaos, and failure-mode hardening

- expand tests around reconnect storms, restarts, auth expiry, provider outage, duplicate submits, and blocked command retries
- add operator remediation where failure handling is still too implicit

### Phase 29: RC readiness and final truth pass

- re-audit every limitation
- move each item to `fully_closed`, `narrowed`, `gated`, or `blocked_external`
- add visible labels, gates, or operator checks for any remaining non-closed area
- publish `docs/RC_READINESS.md`

## Post-29 Mobile Coherence Track

The closure program is now carrying a follow-on mobile coherence pass rather than a new capability expansion. The work stays truth-first and should keep the same source of truth across docs, UI copy, and tests.

### Phase 30: Chat composer and structured response cohesion

- make the chat composer feel full-screen when the user is writing a longer turn, without losing current project/thread context or exit clarity
- render assistant replies as structured blocks where possible, with file references, work summaries, and next actions separated from the main prose
- keep the composer control row compact and honest on narrow screens

### Phase 31: Project root and working-directory truth

- surface a clearer project-root / working-directory model in project detail and project-linked mobile workflows
- keep file context, project context, and terminal context aligned when the user moves between surfaces
- make any root or path labels describe the active project truth rather than a generic folder browser

### Phase 32: Cross-surface continuity

- tighten chat, project, and CLI transitions so the selected workspace, project, thread, and terminal tab restore predictably
- preserve deep-link compatibility while keeping the canonical path obvious
- treat restore behavior as a user-facing continuity feature, not just a state-rehydration detail
- keep compatibility aliases such as `runs` from duplicating visible shell affordances while still focusing the canonical CLI tab

### Phase 33: RC polish and docs parity

- update readiness, testing, usability, and edge-case docs together so the release story stays coherent
- keep the remaining mobile gaps labeled as gated or narrowed instead of drifting into vague improvement language
- close out any copy that still implies more shell, IDE, or attachment behavior than the backend currently supports

## Planned Closure Outcomes

| Limitation | Planned outcome |
| --- | --- |
| Execution isolation truth gap | `narrowed` |
| Terminal capability gap | `narrowed` |
| Usage/budget/pricing inconsistency | `fully_closed` |
| Build/deploy reality gap | `narrowed` |
| Provider/runtime truth gap | `fully_closed` |
| Release posture and billing path uncertainty | `fully_closed` |
| Device support/performance uncertainty | `narrowed` |
| Release-quality safety and observability gap | `narrowed` |
| Mobile coherence across compose, project-root, and restore flows | `narrowed` |

## Stop Conditions

Stop and redesign instead of polishing if any of these remain true near phase 29:

- UI still says `remote sandbox` when the executor is still local-process
- budget guard and usage dashboard still use different pricing math
- unsupported project types can still reach build/deploy without an explicit truth label
- provider picker still hides live-callability or rollout posture behind a generic ready state
- release posture still reads as both consumer and companion at the same time

## Verification Bar

Minimum repo verification after major closure edits:

- `pnpm typecheck`
- `pnpm test`
- `pnpm build`

Targeted verification is required in addition to the repo-wide commands for:

- terminal session lifecycle and replay
- command duplicate protection and cancel semantics
- execution policy narrowing and shell/interpreter blocking
- pricing registry behavior and budget enforcement
- build/deploy project-type gating
- provider capability and readiness rendering
- release-posture and billing-copy truth labels
