# RC Launch Checklist

## Scope

This checklist is for an invited beta release candidate, not a public launch.

## Must Pass

- Launch docs agree on operator-gated beta companion posture.
- The app still shows `Home / Chat / CLI / More` as the compact mobile shell.
- Chat still preserves per-thread provider/model choice and `Planning / Fast`.
- Terminal still stays truthful about durable sessions and non-PTY limits.
- Usage still separates estimated and settled cost.
- BYOK and managed-live posture are both explained truthfully.
- Restricted and suspended workspaces explain the block clearly.
- Support and feedback paths are visible from the main shell.
- Empty states lead the user toward a first action.
- New invited users can understand what Flaude is and how to start.
- Release copy does not imply in-app billing or public launch.

## Should Verify

- first-run sign-in and workspace selection are calm and short
- BYOK setup language is simple enough for a new invited user
- empty states in Home, Chat, CLI, Projects, and Usage point to first value
- gated states distinguish invite, restricted, suspended, and managed-plan-only
- a screen-level QA pass exists for narrow-width mobile behavior
- support and issue-reporting language points to a real operator workflow
- analytics or activation tracking is present in a privacy-conscious form

## Stay Gated

- consumer in-app billing
- open public launch language
- unrestricted shell claims
- PTY-equivalent terminal claims
- unsupported build/deploy claims
- strong managed-isolation claims when the executor is still local-process

