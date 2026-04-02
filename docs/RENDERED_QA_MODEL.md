# Rendered QA Model

## Goal

Strengthen invited-beta confidence with evidence that is closer to real mobile screens than helper-only tests.

## Current Truth

- `apps/mobile` currently has strong helper coverage for truth models and state derivation.
- It now has a rendered screen-tree harness for the highest-risk invited-beta routes and compose states.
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

This pass lands level 2 for the key invited-beta routes and compose surfaces, then documents the remaining device-certification gap explicitly.

## Manual RC Pass Expectations

The manual fallback should always include:

- narrow-width phone check
- focused compose open/close continuity
- restore or reconnect behavior for Chat and CLI
- blocked/restricted/suspended workspace walkthrough
- support flow including `mailto:` fallback

## Remaining Gap To Track

Rendered tree coverage now protects the main invited-beta routes, but helper coverage and manual passes still carry more product-risk than ideal for a release candidate on physical devices. This gap must stay documented in `docs/QA_MATRIX.md` and `docs/TESTING.md`.
