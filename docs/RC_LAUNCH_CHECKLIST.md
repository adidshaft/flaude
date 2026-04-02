# RC Launch Checklist

## Access And Posture

- [x] Invited beta posture is explicit in product copy and docs
- [x] BYOK-first posture is understandable without implying free or unlimited usage
- [x] Managed-live capabilities are clearly tied to approved workspace posture
- [x] Restricted, suspended, invite-only, and device-revoked states are distinct
- [x] No in-app billing or consumer upgrade path is implied

## First-Run And Activation

- [x] A new invited user can understand what Flaude is within minutes
- [x] Workspace selection is obvious and recoverable
- [x] The fastest first-value action is visible on first open
- [x] Onboarding cues stay compact, calm, and dismissible
- [x] First-value routing does not dead-end in empty shells
- [x] Email/password sign-in stays truthful about the invited-beta launch posture
- [x] Privacy Policy, Terms of Service, and Account Deletion links are visible from the auth surface
- [x] In-app account deletion is available because account creation exists in-app
- [x] The first live provider send is blocked behind explicit AI-provider disclosure

## Empty States

- [x] Home empty state points to a useful first action
- [x] Chat empty state points to starting a first thread or continuing a known thread
- [x] CLI empty state points to starting a first session or recovering a known one
- [x] Projects empty state points to opening or seeding the first project context truthfully
- [x] Usage empty state explains posture instead of looking broken

## Trust And Support

- [x] Support and feedback are discoverable from the main shell
- [x] Beta issue reporting is lightweight and usable
- [x] Operator triage paths are documented
- [x] Copy does not overstate launch readiness or platform scope
- [x] No screen suggests the app is more public, more billable, or more capable than it is

## QA Evidence

- [x] Narrow-width mobile behavior is verified on the main flows
- [x] Restore-heavy flows have helper-level and rendered evidence where feasible
- [x] Dense-workspace scanning remains calm enough for mobile use
- [x] Access-state transitions are covered in tests
- [x] The remaining render-test gap is documented honestly if a full harness is not feasible

## Rollout Gates

- [x] `pnpm typecheck` passes
- [x] `pnpm test` passes
- [x] `pnpm build` passes
- [x] Launch docs match the current beta-companion posture
- [x] Edge-case register reflects the remaining rollout risks
- [x] Operators have a clear go/no-go view before widening access

## Remaining Watch Items

- Production legal pages still need to be deployed at the configured external URLs.
- The outside-the-app deletion route now exists in repo-owned config and docs, but still needs production publication.
- If third-party sign-in is reintroduced later, it should be treated as a fresh launch decision with a new policy review.
- Dense transcript and heavy-workspace scanning still need more real-phone passes before widening access materially.
- The rendered harness is stronger than helper-only coverage, but it still is not physical-device certification.
