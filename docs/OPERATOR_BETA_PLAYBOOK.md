# Operator Beta Playbook

## Purpose

This playbook describes how operators should handle invited-beta support, rollout friction, and activation stalls without overstating the current product maturity.

## Watch Closely

- first-run confusion after sign-in
- provider and BYOK setup failures
- restricted or suspended workspace confusion
- blocked CLI or managed-work expectation mismatch
- support reports that indicate route-level or narrow-device regressions

## Support Intake

When a report arrives:

1. confirm workspace, plan, billing status, and workspace status
2. identify the surface and route where the user stalled
3. decide whether the issue is:
   - product bug
   - posture mismatch
   - expectation mismatch
   - operator provisioning issue
4. reproduce on the same route or state before asking for more detail
5. answer with the next allowed step, not just acknowledgement

The support note should be enough to reproduce quickly:

- screen
- route
- workspace and plan
- billing and workspace status
- release and billing access summary
- runtime mode
- risk and unread context
- device identifier

## Activation Review

Use workspace audit visibility to understand whether the invited user:

- signed in successfully
- saw the activation or blocked-state view
- opened provider setup
- saved a provider key
- started first chat
- started first CLI session
- opened first project context
- triggered support reporting

If the user signed in but did not progress beyond activation or blocked-state views, treat that as an activation stall, not just a support message.

## Escalation Rules

- billing or plan restoration stays operator-scoped
- provider provisioning issues should be resolved before advising the user to retry repeatedly
- route-level render problems on narrow screens should be escalated as RC-quality defects
- copy confusion that repeatedly causes stalls should be treated as product work, not just support work

## Do Not Promise

- public-launch timelines
- in-app billing changes
- broader shell access than the current CLI supports
- broader build or deploy support than the project/runtime posture allows
