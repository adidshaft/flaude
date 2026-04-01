# Beta Access Model

## Principle

Flaude is an invited beta, not an open public product.

Access should feel intentional, workspace-based, and reversible by operators when required.

## Access States

| State | Meaning | User-visible truth | Operator truth |
| --- | --- | --- | --- |
| Invited | The workspace exists but the user has not started using it yet | "You were invited to a beta workspace." | Access is provisioned but not yet activated |
| Active | The workspace is usable | "Your workspace is ready." | Normal beta usage is allowed |
| Beta BYOK | The workspace uses workspace keys for live provider access | "Your provider key powers live model access." | Managed live usage remains gated |
| Managed eligible | The workspace can use approved managed live providers | "Managed live access is enabled for this workspace." | Plan and rollout posture allow it |
| Restricted | The workspace is limited by billing or operator action | "This workspace is restricted." | New paid work stays blocked until restored |
| Suspended | The workspace is paused by operator action | "This workspace is suspended." | New work stays blocked until reactivated |
| Revoked | The invite or access has been removed | "Access is no longer available." | The user should be redirected or signed out |

## Posture Rules

- `beta_byok` is the default safe beta lane.
- `pilot_managed`, `team_managed`, and `enterprise` may allow managed live usage if runtime posture says so.
- BYOK does not mean unlimited use or exemption from workspace limits.
- Restricted and suspended workspaces should explain the block instead of failing silently.
- The app should never imply in-app purchase, self-serve plan changes, or public launch readiness.

## User Messaging Rules

- Say what the workspace can do now.
- Say what is blocked and why.
- Say where to go for help or restoration.
- Do not overexplain internal plan mechanics on first contact.

