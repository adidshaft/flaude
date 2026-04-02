# Production Hardening Plan

Status date: 2026-04-02.

## Short Verdict

Flaude is still on the right path: a mobile-first AI workspace with honest project scope, durable mobile context, constrained CLI truth, BYOK-first provider posture, and operator-gated beta rollout.

This cycle is not a redesign. The highest-value work is making the existing product calmer, more dependable, and easier to support under real invited-beta use.

## Already Production-Shaped

- compact `Home / Chat / CLI / More` shell
- truthful invited-beta auth and billing posture
- thread-level provider/model and `Planning / Fast`
- durable workspace, project, thread, and CLI restoration
- honest project-root, file-path, and build/deploy boundaries
- first-send AI disclosure and provider readiness posture

## Still Beta-Shaped

- session restore trusted stored tokens before server revalidation
- realtime auth failures were not handled explicitly on the client
- first-chat retries could duplicate chat-session creation
- some auth logging was still noisier than a launch-ready beta needs
- `More` remains denser than the other core surfaces
- physical-device evidence is lighter than rendered and helper coverage

## This Cycle's Priority Order

1. Restore a truthful verification baseline and keep docs, code, and tests aligned.
2. Harden startup, foreground restore, reconnect, and retry semantics.
3. Make product and support decisions explicit in repo docs instead of implied across code and old RC notes.
4. Keep trimming noisy UI and operator-heavy copy where it does not help beta users.
5. Leave the repo easier to reason about than the post-overhaul baseline.

## Implemented In This Pass

- startup and foreground session reconciliation via `/v1/me`
- tabs gating until stored auth has been resolved once
- realtime handling for structured auth and non-retryable socket errors
- retry-safe idempotency keys for first-turn chat session creation and message submit
- faster project build/deploy recovery by invalidating project, overview, and jobs data together
- quieter mobile auth logging

## Remaining Priorities After This Pass

- trim `More` further without removing truth-bearing support and posture details
- decide whether CLI/build/deploy retries need persisted intent keys beyond the current per-attempt keys
- split or simplify oversized screen and server files where the post-overhaul shape still mixes concerns
- expand real-device evidence before any broader rollout
