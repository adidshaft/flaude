# Launch Readiness Plan

## Purpose

This plan turns the current Flaude beta into a launch-ready invited beta without changing the product posture.

The target remains:

- operator-gated beta companion
- BYOK-first by default
- managed live usage only for approved managed workspaces
- billing and entitlement changes outside the app
- truthful capability labels everywhere the user can see them

## Audit Baseline

### Already launch-shaped

- Mobile shell is compact and stable: `Home / Chat / CLI / More`
- Chat already preserves per-thread provider/model choice and `Planning / Fast`
- Focused compose exists and keeps the active lane visible
- Projects already expose project-root and working-scope truth
- Usage already separates estimated versus settled cost
- Backend execution, pricing, ledger, and operator controls already exist
- More already exposes the launch posture, workspace state, and operator surfaces

### Still beta-only or internal-heavy

- First-run onboarding still needs a clearer activation path
- Beta access and workspace eligibility are not yet explained as a single user journey
- BYOK setup still needs simpler posture language for invited users
- Empty states still need better first-value guidance in every core surface
- Support, feedback, and issue reporting are not yet front-and-center enough for invited beta use
- Rendered mobile screen verification is still thinner than helper coverage

### Still confusing for a new invited user

- What the app can do versus what remains gated by plan or executor posture
- Why BYOK is required in some workspaces and only optional in others
- What happens when the workspace is restricted, suspended, or managed-plan-only
- How to get from sign-in to the first meaningful chat, CLI, or project action
- Where to go when something looks broken versus intentionally blocked

### Highest remaining launch risks

- onboarding friction before first value
- posture drift between docs, copy, and backend truth
- beta gating that feels broken instead of intentional
- QA gaps around narrow-width mobile rendering and stateful restore flows
- unclear support escalation when a workspace is blocked or misconfigured

## Phase Map

| Phase | Focus | Primary Output | Exit Signal |
| --- | --- | --- | --- |
| 96 | Launch-readiness audit and closure map | Truthful launch baseline plus plan/progress docs | The repo agrees on what is launch-shaped, beta-shaped, and gated |
| 97 | First-run onboarding and activation model | Calm sign-in and activation path | A new invited user can understand what Flaude is and how to start within minutes |
| 98 | BYOK setup and provider activation | Clear BYOK-first setup path | A BYOK workspace can reach first success with less confusion |
| 99 | Empty states and first-value paths | Guided empty states in Home, Chat, CLI, Projects, and Usage | Empty workspaces lead users toward useful first actions |
| 100 | Invite, beta access, and gated-state UX | Explicit access-state handling | Gating feels intentional, not broken |
| 101 | Rendered mobile screen verification and QA matrix | Stronger screen-level confidence | Mobile behavior has evidence beyond helper-only tests |
| 102 | Support, feedback, and issue-reporting readiness | Lightweight reporting and operator triage path | Beta users know how to ask for help and operators know where to look |
| 103 | Trust, safety, and noisy-beta cleanup | Reduced internal noise in touched surfaces | The product sounds and behaves less like an internal tool |
| 104 | Analytics, activation funnel, and beta operations | Minimal activation instrumentation plus operator workflow | The team can measure whether invited users are activating |
| 105 | RC-style launch truth pass | Final launch-readiness audit and closure docs | No major launch gap is hidden or overstated |

## Guardrails

- Do not add consumer billing flows in-app while the launch posture docs gate them.
- Do not add public-launch language or visuals while the product remains beta-gated.
- Do not remove model choice, mode choice, or usage visibility.
- Keep sidebar, sheets, and popups secondary to the main work surfaces.
- Keep launch truth ahead of polish if the two ever conflict.

