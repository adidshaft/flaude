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

## Open Gaps To Keep Gated

- public-launch language
- in-app billing or upgrade claims
- unrestricted shell framing
- PTY-equivalent CLI language
- broad deploy-anything claims
- stronger isolation guarantees than the current executor posture actually provides
