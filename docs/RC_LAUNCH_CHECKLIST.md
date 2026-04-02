# RC Launch Checklist

## Access And Posture

- [ ] Invited beta posture is explicit in product copy and docs
- [ ] BYOK-first posture is understandable without implying free or unlimited usage
- [ ] Managed-live capabilities are clearly tied to approved workspace posture
- [ ] Restricted, suspended, invite-only, and revoked states are distinct
- [ ] No in-app billing or consumer upgrade path is implied

## First-Run And Activation

- [ ] A new invited user can understand what Flaude is within minutes
- [ ] Workspace selection is obvious and recoverable
- [ ] The fastest first-value action is visible on first open
- [ ] Onboarding cues stay compact, calm, and dismissible
- [ ] First-value routing does not dead-end in empty shells

## Empty States

- [ ] Home empty state points to a useful first action
- [ ] Chat empty state points to starting a first thread or continuing a known thread
- [ ] CLI empty state points to starting a first session or recovering a known one
- [ ] Projects empty state points to creating or opening the first project
- [ ] Usage empty state explains posture instead of looking broken

## Trust And Support

- [ ] Support and feedback are discoverable from the main shell
- [ ] Beta issue reporting is lightweight and usable
- [ ] Operator triage paths are documented
- [ ] Copy does not overstate launch readiness or platform scope
- [ ] No screen suggests the app is more public, more billable, or more capable than it is

## QA Evidence

- [ ] Narrow-width mobile behavior is verified on the main flows
- [ ] Restore-heavy flows have at least helper-level and preferably render-level evidence
- [ ] Dense-workspace scanning remains calm enough for mobile use
- [ ] Access-state transitions are covered in tests
- [ ] The remaining render-test gap is documented honestly if a full harness is not feasible

## Rollout Gates

- [ ] `pnpm typecheck` passes
- [ ] `pnpm test` passes
- [ ] `pnpm build` passes
- [ ] Launch docs match the current beta-companion posture
- [ ] Edge-case register reflects the remaining rollout risks
- [ ] Operators have a clear go/no-go view before widening access

