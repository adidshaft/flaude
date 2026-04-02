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

- `More` remains denser than the other core surfaces
- AI disclosure is server-backed now, but it is still not a broader legal-consent ledger
- CLI/build/deploy retries now reuse persisted mobile intent keys, but they still are not a full offline mutation queue
- physical-device evidence is lighter than rendered and helper coverage

## This Cycle's Priority Order

1. Restore a truthful verification baseline and keep docs, code, and tests aligned.
2. Harden startup, foreground restore, reconnect, and retry semantics.
3. Make product and support decisions explicit in repo docs instead of implied across code and old RC notes.
4. Keep trimming noisy UI and operator-heavy copy where it does not help beta users.
5. Leave the repo easier to reason about than the post-overhaul baseline.

## Implemented In This Pass

- runtime prompt windowing now keeps a small recent lookback and deterministic compact summary instead of a count-only placeholder
- chat send paths no longer need a separate full-history count query just to describe omitted context
- realtime auth expiry now prefers refresh-and-reconnect when the device still has a valid refresh path
- API auth logs are quieter in test and less noisy around successful login bookkeeping
- startup and foreground session reconciliation via `/v1/me`
- retry-safe idempotency keys for first-turn chat session creation and message submit

## Remaining Priorities After This Pass

- trim `More` further without removing truth-bearing support and posture details
- extend persisted retry intents only if more ambiguous mutation paths prove they need the same protection
- split or simplify oversized screen and server files where the post-overhaul shape still mixes concerns
- expand real-device evidence before any broader rollout
