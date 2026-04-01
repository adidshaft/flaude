# Production Push Checklist

This checklist is for production-safe repo pushes and deployment pushes during the current closure cycle.

## Before You Commit

- confirm the work matches the current truth model for chat, project scope, terminal scope, and provider/runtime posture
- update relevant docs when copy, behavior, or scope boundaries changed
- avoid bundling unrelated workspace changes into the same commit

## Before Each Functional Commit

Run:

- `pnpm typecheck`
- `pnpm test`
- `pnpm build`

If the commit is docs-only, note that explicitly in the milestone report instead of pretending the full suite ran.

## Mobile Truth Checks

- Chat still reads as conversation-first, not a provider dashboard
- the composer controls remain thread-local and clearly scoped
- assistant rendering is more structured only where the client can derive that structure honestly from message text
- project detail uses `project root` or explicit file-directory language instead of implying persistent cwd restore
- CLI continues to describe durable tabs and replay honestly without implying PTY behavior
- deep links and cross-surface transitions still resolve to canonical routes

## Pre-Push Repo Verification

Run:

- `pnpm typecheck`
- `pnpm test`
- `pnpm build`

Then confirm:

- no failing mobile unit tests around work-context, project detail, chat workspace, or navigation continuity
- no doc language contradicts current runtime truth
- README links still point to the right verification and deployment docs

## Pre-Deploy Verification

- confirm the target image tag already exists if using the default prebuilt-first flow
- confirm deploy posture matches the safer intended path:
  - `DB_CONNECTIVITY_MODE=private_ip`
  - internal sandbox ingress when the VPC path is ready
  - digest-pinned deploys unless an emergency tag fallback is intentional
- confirm live-provider posture is fail-closed and the allowlist is deliberate

## Smoke Checks After Push Or Deploy

- `GET /health` reports the intended runtime posture
- provider catalog matches the intended rollout posture
- a safe terminal command can still complete end to end
- chat, project, and CLI routes reopen durable context cleanly after refresh or app resume
- notification/deep-link routing still prefers canonical surface links

## Milestone Reporting Format

Each milestone report should include:

- what changed
- what commit was created
- what tests passed
- what was deferred
- what edge cases were found
