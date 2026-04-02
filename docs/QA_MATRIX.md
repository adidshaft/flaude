# QA Matrix

## Purpose

This matrix tracks the strongest practical rendered verification available in the current mobile repo.

The goal is not to fake a device lab. The goal is to prove the app renders truthful invited-beta screens for the flows most likely to regress.

## Rendered Coverage

| Flow | Coverage shape | Current status | Notes |
| --- | --- | --- | --- |
| Sign-in / first-run | Rendered screen tree for the sign-in route | Covered | Verifies landing copy, auth affordance, and advanced connection disclosure |
| Home empty | Rendered screen tree for the home route with empty workspace data | Covered | Verifies calm empty-state guidance and next actions |
| Home active | Rendered screen tree for the home route with active threads, CLI, and project context | Covered | Verifies active work prioritization and resume actions |
| Home blocked | Rendered screen tree for the home route with blocked work | Covered | Verifies blocked-work escalation copy |
| Invite / restricted / suspended | Rendered access-state banners in the home route | Covered | Verifies beta, restricted, and suspended posture copy |
| Chat compact compose | Rendered compact composer component | Covered | Verifies current-lane controls and the focus/expand affordance |
| Chat focused compose | Rendered focused composer modal | Covered | Verifies thread-local context, compact action row, and collapse control |
| Chat dense transcript / thread list | Rendered chat route plus sidebar interaction | Covered | Verifies transcript collapsing and project-thread scanning under heavier state |
| CLI active / resumable | Rendered terminal route with running and idle sessions | Covered | Verifies session-strip counts and resumable tab entry points |
| CLI dense session list | Rendered terminal route plus sidebar interaction | Covered | Verifies active/idle/archived counts and long session labels under heavier state |
| More support fallback | Rendered More route plus support interaction | Covered | Verifies mailto failure fallback and share-path recovery from the support surface |
| Usage healthy | Rendered usage route with settled work and healthy posture | Covered | Verifies settled totals and calm plan/billing copy |
| Usage warning / restricted | Rendered usage route with pending settlement or restricted billing | Covered | Verifies warning posture and the operator/admin next action |

## Still Infeasible

- real-device pixel certification across small, old, and low-memory phones
- keyboard animation timing and focus-ring behavior on iOS and Android hardware
- push-notification deep-link timing under actual OS backgrounding
- true gesture behavior for swipe, scroll velocity, and modal drag dismissal
- full browser-like screenshot diffing across device classes

## Gap Statement

The repo now has a truthful rendered tree harness for the critical beta flows, but it is still a test-renderer harness, not a physical device certification suite.

## Narrow-State Follow-Up

- shared pills, buttons, section titles, and list rows now clamp long text more safely on narrow screens
- workspace context cards now split labels from values instead of concatenating them into one crowded line
- `apps/mobile/src/components/work-context.test.tsx` protects the compact context-card shape directly alongside the route render suite
- dense transcripts, heavier CLI session states, and the `More` support fallback now have rendered coverage, but they still need additional real-phone passes before widening access materially
