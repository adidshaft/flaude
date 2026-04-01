# Launch Readiness Progress

## Baseline

Status: phase 96 begins from a truthful beta-companion baseline on 2026-04-02.

This branch now includes launch-readiness product work in addition to the audit/docs scaffold. The current push is making the launch posture easier to understand, easier to activate, and easier to support without overstating capability.

## Short Audit

### Still on the right path

- Flaude still reads as a mobile-first AI workspace, not a generic remote desktop.
- The product shell is already coherent and compact.
- Chat, Projects, Usage, and More already surface real workspace truth.
- Billing and execution truth are already much better than the earlier beta state.

### Already launch-shaped

- Per-thread provider and mode choices are real.
- Durable terminal sessions and project-aware context are real.
- Usage visibility and plan posture are already visible.
- Operator/admin controls are already present.
- The launch docs already agree on operator-gated beta, BYOK-first, and web/admin billing only.

### Still beta-shaped

- First-run onboarding is still too implicit.
- Beta access posture is not yet explained as a friendly activation funnel.
- Some empty states still feel like a blank workspace instead of a guided workspace.
- Support and feedback paths are still too hidden for a real invited beta.
- Screen-level verification is still weaker than helper-level verification.

### Still internal-heavy

- Several admin and operator controls are visible in the same shell as user work.
- The current app can still sound like a control plane before it sounds like a product.
- The latest-risk copy is still concentrated in More and usage-adjacent surfaces.

### Risks that most threaten a clean beta launch

- A new invited user does not reach first value quickly enough.
- BYOK and managed-plan posture remain confusing in the first session.
- Gated states feel broken instead of intentional.
- QA evidence for mobile rendering and restore flows remains too thin.
- Support handoff is not visible enough when a workspace is blocked or restricted.

## Phase Log

### Phase 96: Launch-readiness audit and closure map

Status: complete

What changed:

- audited the current repo posture against the launch-readiness goal
- confirmed the product is still on the intended path
- identified launch-shaped, beta-shaped, and internal-heavy areas
- established the current risk order for the rest of the cycle

What was found:

- launch-shaped: shell stability, thread-local model and mode choice, project-root truth, usage truth, operator controls, billing truth
- beta-shaped: onboarding, activation, empty states, support discoverability, screen-level QA
- internal-heavy: admin surfaces, control-plane language, operator copy density

Deferred:

- deeper rendered-screen automation beyond the current QA matrix and helper coverage
- broader operator cleanup outside the first-run and activation surfaces

### Phase 97-100: First-run, BYOK, empty-state, and access-state push

Status: implemented in this branch

What changed:

- refined the sign-in screen to explain invited-beta, workspace-first, and BYOK-first posture in a calmer first-run frame
- persisted available workspaces in session state so the first-run path can select the most useful workspace instead of dropping the user into an opaque default
- added onboarding helpers and access-state helpers that keep Home, Chat, Projects, Usage, and More aligned on activation truth
- added guided empty-state prompts for first chat, first CLI work, first project context, usage review, and blocked-workspace recovery
- made restricted and suspended states read as intentional workspace posture instead of generic failure

Why it improves launch readiness:

- invited users now get a clearer path from sign-in to first value
- workspace posture is easier to understand before starting paid or gated work
- empty workspaces feel guided instead of unfinished

Deferred:

- broader first-project creation flows on mobile
- more advanced in-product onboarding beyond the current compact posture cues

### Phase 101-102: QA, support, and issue-reporting readiness

Status: partially implemented in this branch

What changed:

- added the beta support lane in `More` with a compact issue brief and reporting path
- documented the QA matrix, support workflow, and updated testing posture
- kept the current QA truth conservative: helper-level automation is stronger, while rendered mobile verification still needs additional evidence

Why it improves launch readiness:

- beta users have a clearer path to ask for help
- operators have a more explicit triage workflow
- the repo documents the remaining rendered-screen verification gap instead of hiding it

Deferred:

- deeper rendered-screen automation
- richer support routing beyond the lightweight beta posture

### Phase 103-104: Trust cleanup and activation instrumentation

Status: partially implemented in this branch

What changed:

- added minimal activation checkpoints for sign-in, activation visibility, provider setup, provider-key save, first chat, first CLI session, first project open, and support reporting
- stored the checkpoints as workspace audit events instead of adding a separate noisy analytics pipeline
- kept instrumentation scoped to invited-beta activation and blocked-state understanding

Why it improves launch readiness:

- operators can now see whether invited users are actually activating
- the activation funnel is measurable without drifting into consumer-style analytics
- the instrumentation stays aligned with the product's existing audit and operator-control posture

Deferred:

- richer funnel analysis
- any broad analytics surface that would imply a more mature product-analytics stack than currently exists

### Remaining closure work

The next pass should concentrate on the items still not fully closed:

1. strengthen rendered mobile verification beyond helper-level evidence
2. close the remaining noisy-beta copy and operator-heavy language in touched flows
3. run the RC-style launch truth pass and update closure docs against the shipped branch state

## Open Gaps To Keep Gated

- consumer in-app billing
- public-launch messaging
- unrestricted shell claims
- full PTY language for Terminal
- unsupported mobile-app build/deploy claims
- strong-isolation language when the active executor is not actually managed-isolated
