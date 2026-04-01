# Phase 41-51 Testing

## Automated Gates

Run from `/Users/amanpandey/projects/flaude`:

```bash
pnpm typecheck
pnpm test
pnpm build
```

## Regression Focus

### Home

- return-to-work hierarchy makes the most relevant action obvious
- section collapse defaults and persisted collapse state remain consistent
- empty/loading/error states stay compact and calm
- blocked, failed, queued, active, and completed work classification stays accurate

### Chat

- project-grouped thread navigation remains stable under large sets
- current thread restoration remains correct after refresh or context change
- linked CLI and deployment actions route to the right destination
- multi-linked CLI session selection does not jump arbitrarily

### CLI

- active session selection remains stable through refresh and deep links
- create/resume/reopen/archive flows stay truthful and distinct
- command composer busy and disabled states prevent duplicate anxiety
- history reuse and recent-session access remain correct

### More

- visible quick actions remain `Usage`, `Account`, and role-aware `Control Center`
- unauthorized users do not see operator-only affordances
- quick-action copy does not imply in-app billing or unsupported admin actions

### Resilience

- workspace-scoped collapse, thread, and terminal selections survive app resume
- reconnect and stale-query refresh preserve the last useful context
- duplicate taps and duplicate notification/deep-link opens do not stack broken state

### Heavy Workspace

- Home, Chat, and CLI remain scannable with many projects, threads, sessions, and jobs
- high-volume screens do not regress into excessive vertical fatigue

## Manual Mobile Pass

Verify these flows on a phone-sized screen:

1. Open app to `Home` and identify the next likely action in a few seconds.
2. Continue a recent thread from `Home`.
3. Switch projects and threads quickly from `Chat`.
4. Jump from `Chat` into a linked CLI session, including a thread with multiple linked sessions.
5. Start a new terminal tab from `CLI`.
6. Resume, rename, archive, and reopen CLI sessions without losing clarity.
7. Open `Usage`, `Account`, and `Control Center` from `More` with the correct role-aware visibility.
8. Reopen the app after backgrounding and confirm Home, Chat, and CLI restore useful prior context.

## Truth Checks

- CLI never implies unrestricted PTY, cursor control, or remote-desktop behavior.
- Empty states always explain the next truthful action.
- Deployment/build entry points do not promise unsupported project behavior.
- More does not leak operator-only controls to non-operators.
