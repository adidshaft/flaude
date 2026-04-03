# Product Audit

Status date: 2026-04-02.

## Verdict

Flaude is still on the intended path. The current repo reads as a mobile-first AI workspace with durable Chat, CLI, project, and usage context rather than a generic remote desktop, fake shell, or broad self-serve SaaS control plane.

The Gemini-driven mobile overhaul improved density, focus, and thread-local control. The remaining work is mostly closure work: making boundaries more explicit, trimming secondary-surface noise, and tightening recovery behavior around the already-correct product core.

## What Flaude Is Supposed To Do

- keep workspace, project, thread, and terminal context legible on a phone
- make Chat the primary collaboration surface with explicit provider/model/mode choice
- provide durable, constrained CLI sessions without claiming PTY or unrestricted shell semantics
- keep project files, build/deploy history, and supported artifact flows attached to a truthful project model
- expose usage, billing posture, and support posture without implying in-app checkout or self-serve maturity

## What Is Already Production-Shaped

- compact `Home / Chat / CLI / More` shell with visible current context
- thread-level provider/model and `Planning / Fast`
- durable session records for Chat and CLI
- honest project-root, file-path, and artifact-capability posture
- BYOK-first and operator-gated managed-provider posture
- usage and billing visibility without in-app purchase claims
- invited-beta auth narrowed to email/password only

## What Is Still Beta-Shaped

- `More` remains denser and more operator-heavy than the core work surfaces
- physical-device evidence still trails rendered and helper coverage
- AI disclosure is now server-backed, but real-device execution evidence still needs to catch up
- some older helper copy still repeats product truth instead of helping action choice
- build/deploy and CLI retries are now replay-safe for the invited-beta posture, even though a broader offline outbox model remains intentionally out of scope

## Surface Audit

### Sign-in

Keep:

- compact email/password flow
- legal links
- invited-beta framing

Simplify:

- avoid extra environment/debug noise on the launch surface

### Home

Keep:

- workspace context
- resume-first action hierarchy
- blocked and restricted visibility

Simplify:

- repeated state detail that does not improve first-action choice

### Chat

Keep:

- thread-local provider/model choice
- `Planning / Fast`
- focused compose
- linked CLI truth

Simplify:

- helper chrome that competes with the transcript
- context insertion that repeats static scope text without adding useful retrieval value

### CLI

Keep:

- durable tabs
- replay-safe state
- executor-dependent input truth

Simplify:

- busy session-management chrome
- any wording that drifts toward full-terminal equivalence

### Projects

Keep:

- project-root and selected-path truth
- file browsing and local-draft preservation
- narrow build/deploy claims tied to actual artifact support

Simplify:

- repeated helper text explaining the same project-scope idea

### Usage

Keep:

- settled versus pending split
- operator-managed billing posture
- threshold visibility

Simplify:

- internal-sounding reconciliation detail that does not change the next allowed action

### More

Keep:

- support entry point
- account and deletion access
- provider readiness and release posture
- role-gated operator visibility

Simplify:

- normal-user exposure to operator-heavy controls
- repeated posture copy when one truthful summary would do

## Keep, Simplify, Remove, Defer

Keep:

- the mobile overhaul gains that improved density and focus
- thread-local AI controls
- durable CLI and project continuity

Simplify:

- `More`
- repeated helper copy
- secondary chrome around Chat and Projects

Remove when safe:

- stale rollout-era wording
- duplicated support or posture explanations

Defer:

- broader device certification
- a broader legal-consent ledger beyond the current server-backed AI disclosure acknowledgment
- any posture that implies PTY, deploy-anything, or in-app billing maturity
