# Rendered QA Model

## Goal

Strengthen invited-beta confidence with evidence that is closer to real mobile screens than helper-only tests.

## Current Truth

- `apps/mobile` currently has strong helper coverage for truth models and state derivation.
- It does not yet have a broad rendered route harness for phone-sized flows.
- A full device E2E setup is not currently established in this repo.

## What This Pass Should Prove

Priority rendered evidence should cover:

- sign-in and first-run posture
- Home in empty and active states
- Chat in compact and focused compose states
- CLI with active or resumable sessions
- Usage in healthy and warning states
- blocked, restricted, and suspended access messaging

## Acceptable Evidence Ladder

From strongest to weakest:

1. rendered screen tests with phone-sized dimensions
2. route-level component render tests with realistic props and state
3. helper-level tests paired with a documented manual QA script

If this pass cannot land level 1 for every route, it should land the strongest truthful mix available and document the remaining gap explicitly.

## Manual RC Pass Expectations

The manual fallback should always include:

- narrow-width phone check
- focused compose open/close continuity
- restore or reconnect behavior for Chat and CLI
- blocked/restricted/suspended workspace walkthrough
- support flow including `mailto:` fallback

## Remaining Gap To Track

Until a fuller rendered route harness exists, helper coverage and manual passes still carry more product-risk than ideal for a release candidate. This gap must stay documented in `docs/QA_MATRIX.md` and `docs/TESTING.md`.
