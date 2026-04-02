# RC Closure Plan

## Purpose

This pass moves Flaude from a launch-shaped invited beta toward a release-candidate-quality invited beta.

The goal is not to add major new capability. The goal is to make the current product:

- better verified on real mobile layouts
- calmer and more trustworthy in copy
- easier to support during invited rollout
- less noisy in debug-era behavior
- more clearly documented in what is ready versus still gated

## Current Product Truth

- Flaude is a mobile-first AI workspace.
- The shell remains `Home / Chat / CLI / More`.
- Chat keeps per-thread model choice and `Planning / Fast`.
- CLI remains a constrained non-PTY workbench.
- Build and deploy stay narrower than "deploy anything."
- The launch posture remains invited and operator-gated.
- BYOK stays first-class, with managed live usage limited to approved workspace posture.
- Billing and entitlement changes remain outside the mobile app.

## RC Audit Baseline

### Already RC-shaped

- The mobile shell is compact and coherent.
- Thread-local provider/model and conversation mode truth are already real.
- Focused compose exists and preserves thread-local context.
- Project-root and working-scope truth are already visible.
- Durable CLI sessions and restore-aware runtime context are already real.
- Usage, plan, BYOK, and billing posture are materially more honest than earlier beta states.
- Launch-readiness docs already protect against public-launch or in-app-billing overclaim.

### Still beta-shaped or under-verified

- Most mobile confidence still comes from helper-level tests, not rendered screens.
- Narrow-width and dense-workspace behavior is only partially proven.
- Focused compose, restore, and reconnect behavior need stronger route-level confidence.
- Support fallback behavior is present but not yet fully RC-crisp.
- Some user-facing copy still sounds closer to a control plane than a product.

### Still internal-heavy or noisy

- `More` still carries a lot of operator and rollout posture in one place.
- Auth and auth-adjacent flows still include development-time logging that is safe but noisy.
- Some wording still reflects backend implementation or operator mechanics too directly.

### Highest Remaining RC Risks

1. A route-level or layout regression slips past helper tests on a narrow phone.
2. Focused compose, dense thread state, or restore flows feel fragile in real use.
3. Gated states still read as backend posture leaking through instead of product-grade explanation.
4. Support fallback and operator response expectations are not obvious enough under live invited usage.
5. Docs and code drift apart on how "ready" the invited beta actually is.

## Phase Map

| Phase | Focus | Primary output | Exit signal |
| --- | --- | --- | --- |
| 105 | RC audit and closure map | truthful RC baseline and closure docs | repo agrees on what is RC-shaped and what is still gated |
| 106 | Rendered mobile verification | strongest feasible rendered screen evidence | key invited-beta flows have evidence beyond helpers |
| 107 | Narrow-device and dense-workspace QA | tighter mobile layout behavior | dense and narrow states feel calmer and less brittle |
| 108 | Trust and copy cleanup | more product-grade user language | user-facing copy sounds calm, compact, and truthful |
| 109 | Support and feedback readiness v2 | stronger fallback and operator path | support feels dependable for invited rollout |
| 110 | Access-state trust refinement | clearer gated-state messaging | blocked states feel intentional, not broken |
| 111 | Noisy-beta cleanup | reduced debug-era behavior | touched flows feel safer and less internal |
| 112 | Activation and operator visibility review | tighter instrumentation review | operators can tell where activation stalls |
| 113 | RC-style full truth pass | final docs/checklist reconciliation | no major gap is hidden or overstated |
| 114 | Final invited-beta RC summary | closure summary for operators and product | repo ends in a trustworthy invited-beta RC posture |

## Guardrails

- Do not add public-launch language.
- Do not add consumer billing UI.
- Do not widen CLI, build, deploy, or isolation claims beyond backend truth.
- Keep primary screens minimal and calm.
- Keep sheets, sidebars, and popups secondary.
- Prefer truthful gating over friendlier but inaccurate copy.
