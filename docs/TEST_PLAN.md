# Flaude Test Plan

## Quality Gates

Flaude should not launch without:

- replay-safe job orchestration
- end-to-end usage reconciliation
- visible and queryable abuse/audit controls

## Test Layers

### Unit

- context budgeting
- token estimation math
- risk scoring
- idempotency hashing
- quota calculations
- command classification
- sandbox path confinement and cleanup manifesting

### Integration

- auth refresh and step-up flow
- workspace isolation
- chat turn submission and streaming
- run creation, cancel, resume
- usage ledger estimate and settlement
- notification and deep-link payload generation
- build and deploy artifact manifest creation
- job.updated lifecycle audit events

### Contract

- provider adapters normalize errors and capabilities
- sandbox adapters respect lifecycle and limit contracts
- artifact storage adapters preserve tenant scoping

### Abuse And Failure Mode

- replay attempts
- burst prompting
- token drain loops
- secret exfiltration via logs
- queue retry storms
- sandbox timeout
- provider outage
- partial stream recovery
- run workspace cleanup failure
- path traversal attempts in project files

### Mobile E2E

- onboarding
- reconnect after background
- offline draft restore
- usage dashboard refresh
- notification deep-link reopen

## Release Evidence

- CI passes on unit, integration, and contract suites
- One end-to-end demo flow passes from onboarding to preview
- Usage reconciliation report shows acceptable drift
- Manual operator drill validates suspend, kill switch, and key revocation

## Current Repo Evidence

- Unit tests cover security helpers and runtime budgeting.
- Integration testing covers auth, chat, build, usage reconciliation, notifications, artifact access, step-up gating, deploy controls, and workspace suspension through the Fastify API and embedded worker loop.
- Test helpers in `apps/api/src/test-helpers.ts` keep server lifecycle, auth headers, and retry-wait logic consistent across API suites.
- The verification pass for this track is currently blocked by concurrent runtime/execution package edits and an unrelated mobile typecheck regression outside the API/docs lane.
- Before those concurrent changes, workspace-wide `typecheck`, `test`, and `build` had been passing on the current codebase.
