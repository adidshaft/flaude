# Flaude Unit Economics

## Current Truth

Flaude already tracks estimated and settled usage, but the pricing logic is not yet fully versioned across every surface. This document therefore separates:

- what is implemented now
- what must become a stricter source of truth in phases 16+

## Language Rules

- `estimated`: pre-settlement forecast based on the price table available at request time
- `pending`: estimated work still waiting for settlement
- `settled`: provider or internal cost finalized into the ledger
- `reversed`: a previously estimated or settled entry that was later canceled or corrected
- `drift`: the delta between estimated and settled outcomes

The UI must not flatten these into a single “cost” number.

## Present Cost Drivers

- chat turns
- terminal / run jobs
- preview builds
- deploy jobs
- notification infrastructure overhead is operational, not currently first-class user billing

## Current Gaps

- pricing is not yet expressed as an explicit versioned registry
- preflight estimates are not yet consistently scoped per chat thread / project / terminal session
- build/deploy estimates are still lighter-weight than they need to be
- reversed/corrected settlement flows need clearer user-facing labeling

## What The Current Branch Added

- terminal sessions now exist as first-class durable objects, which gives phase 16 a truthful attribution handle for future per-session usage views
- chat, project, and terminal context are now explicit enough on mobile that preflight cost hints can be attached to the right surface later instead of a generic workspace total

## Target Pricing Model

The next pricing implementation should centralize a registry with:

- `pricingVersion`
- provider
- model
- input token rate
- output token rate
- cached-input rate where relevant
- non-token job pricing inputs where relevant
- effective date / rollout window

Every estimate and settlement record should reference the exact pricing version used.

## Working Assumptions For Planning

These are planning assumptions, not user-facing promises:

- median mobile builder:
  - short chat-driven sessions
  - light terminal usage
  - occasional preview builds
  - low daily spend, but frequent interrupt/resume behavior
- heavy mobile operator:
  - repeated chat/terminal switching
  - more active preview/build/deploy usage
  - higher reconciliation attention because more work is in flight at once

## Product Rules

- show preflight cost hints before sending chat, running a command, building, or deploying when estimates are available
- show settled vs pending separately
- never imply app-store-grade subscription billing precision when the branch is still estimate-first
- keep workspace budgets and token caps explicit and enforceable

## Phase 16 Exit Criteria

- one pricing source of truth drives all estimates and settlements
- every ledger entry records pricing version metadata
- drift and reversal states are visible in both the API and mobile UI
- per project / thread / terminal session attribution is available
