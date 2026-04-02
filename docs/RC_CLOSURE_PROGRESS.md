# RC Closure Progress

## Baseline

Status: phase 105 starts from a launch-shaped invited-beta baseline on 2026-04-02.

The previous cycle already improved onboarding, empty-state guidance, access-state clarity, support discovery, and minimal activation instrumentation. This pass focuses on the remaining RC-quality gaps rather than introducing new major product capability.

## Short Audit

### Still on the right path

- Flaude still reads as a mobile-first AI workspace rather than a generic remote desktop.
- The compact shell still fits the intended product shape.
- Provider/runtime, project-scope, and billing truth remain stronger than the surrounding beta polish gaps.
- The launch and monetization docs still keep capability claims conservative.

### What already feels RC-shaped

- durable workspace-aware shell and route structure
- per-thread provider/model and `Planning / Fast`
- focused compose that preserves thread-local state
- project-root and working-scope truth
- durable CLI session model
- usage, plan, BYOK, and billing posture visibility
- launch-readiness and activation docs that already discourage overclaim

### What still feels beta-shaped

- rendered mobile verification is improving, but still not equivalent to physical-device certification
- narrow-device and dense-state behavior is not yet strongly proven
- support fallback behavior is visible but not fully battle-tested
- some copy still sounds like rollout or operator language instead of product guidance
- final RC checklist and edge-case register still need a new truth pass after closure work lands

### What still feels too internal or noisy

- auth-related dev logging remains louder than an RC-quality beta needs
- some support and access wording still names the mechanism before the user outcome
- operator surfaces in `More` still risk reading as raw control-plane plumbing

### Most important remaining rollout risks

- route-level render regressions on phone-sized layouts
- focused compose or restore-state brittleness under real use
- inconsistent blocked/restricted/suspended language across surfaces
- support fallback confusion when `mailto:` is unavailable
- stale RC docs that understate or overstate readiness after implementation changes

## Phase Log

### Phase 105: RC audit and closure map

Status: completed

What changed:

- audited the existing launch-ready invited-beta posture against RC-quality goals
- identified rendered verification, trust copy, support fallback, and noisy-beta cleanup as the remaining major themes
- established a new RC-specific closure plan and progress log

Deferred:

- all product-code changes in this phase
- final checklist and summary updates until implementation is complete

### Phase 106: Rendered mobile verification pass

Status: completed

What changed:

- added a rendered mobile screen-tree harness in `apps/mobile` for invited-beta-critical routes and compose surfaces
- covered sign-in, Home empty and active states, access banners, compact and focused compose, CLI active/resumable sessions, and Usage healthy/warning states
- documented the new rendered evidence in `docs/QA_MATRIX.md`, `docs/RENDERED_QA_MODEL.md`, and `docs/TESTING.md`

Edge cases found:

- the current harness needed explicit node mocks for event/listener-aware React Native Web components
- focused compose required inline modal rendering in tests to keep route-level assertions stable without introducing a fake device lab

Deferred:

- real-device pixel verification
- keyboard, gesture, and background/resume timing on physical iOS and Android hardware
- broader dense-workspace and narrow-device polish beyond the currently covered route states

### Phase 107: Narrow-device and dense-workspace QA

Status: in progress

What changed:

- tightened shared pills, buttons, list rows, and section titles so long text clamps more safely on narrow screens
- reworked workspace context cards so labels and values stay separated instead of collapsing into one crowded line
- added direct component coverage for the compact context-card shape

Edge cases found:

- route-level render coverage was not enough on its own to catch context-card density issues
- several crowded states came from shared primitives rather than one specific screen

Deferred:

- denser CLI, transcript, and More control-center states beyond the shared primitive fixes

### Phase 109 and 111 groundwork: support readiness and noisy-beta cleanup

Status: in progress

What changed:

- support briefs now include route context in addition to the current screen
- support fallback now keeps retry and share actions visible after mail-draft failures
- support activation tracking now records success after the report action actually opens or shares
- client auth failure logs were reduced from error-heavy output to quieter debug traces in touched flows

Deferred:

- broader cleanup of internal wording outside the touched support, onboarding, and access surfaces

### Phase 108, 110, and 112 follow-through: trust copy, access clarity, and activation visibility

Status: in progress

What changed:

- softened invited-beta onboarding, access-banner, Home, More, and Usage wording so touched surfaces describe the user outcome before the mechanism
- renamed the support brief to a calmer support note and kept route-aware context in the report body
- kept activation review truthful by documenting that support reporting now carries route context for operator triage

Edge cases found:

- rendered verification correctly caught a stale `Current context` assertion after the Home card was renamed to `Workspace context`
- `More` still concentrates a lot of operator-adjacent surface area, so copy cleanup helps but does not remove the need for cautious RC wording there

Deferred:

- broader wording cleanup across older Chat and notification strings that still use earlier beta-era `lane` terminology

## Open Gaps To Keep Gated

- public-launch language
- in-app billing or upgrade claims
- unrestricted shell framing
- PTY-equivalent CLI language
- broad deploy-anything claims
- stronger isolation guarantees than the current executor posture actually provides
