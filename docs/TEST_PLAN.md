# Flaude Test Plan

## Quality Gates

Flaude should not launch without:

- replay-safe job orchestration
- end-to-end usage reconciliation
- visible and queryable abuse/audit controls
- workspace admin review controls and step-up-protected suspend/reactivate flows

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
- job inspection and event replay from the API
- usage ledger estimate and settlement
- usage reconciliation views with breakdown and threshold states
- notification and deep-link payload generation
- notification-device registration and revocation
- notification receipt polling and dead-device revocation
- workspace admin inspection and patch flows
- build and deploy artifact manifest creation
- job.updated lifecycle audit events
- artifact store promotion and authenticated artifact reads

### Contract

- provider adapters normalize errors and capabilities
- sandbox adapters respect lifecycle and limit contracts
- signed worker-to-sandbox handoff and replay protection
- artifact storage adapters preserve tenant scoping

### Abuse And Failure Mode

- replay attempts
- burst prompting
- token drain loops
- secret exfiltration via logs
- queue retry storms
- sandbox timeout
- sandbox service replay attempts and signature mismatch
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
- Unit tests also cover mobile notification routing, token/platform normalization helpers, push receipt handling, worker notification delivery loops, and local artifact-store behavior.
- Unit and integration tests now also cover signed managed-vendor dispatch, sandbox-service execution polling, and replay blocking.
- Integration testing covers auth, chat, build, usage reconciliation, notifications, artifact access, step-up gating, deploy controls, workspace-scoped provider catalog behavior, notification-device registration, workspace suspension, workspace admin inspection/update, and job inspection/cancel through the Fastify API and embedded worker loop.
- Test helpers in `apps/api/src/test-helpers.ts` keep server lifecycle, auth headers, and retry-wait logic consistent across API suites.
- Workspace-wide `typecheck`, `test`, and `build` are currently passing on the branch after the runtime, execution, mobile, and control-plane integration commits landed together.
