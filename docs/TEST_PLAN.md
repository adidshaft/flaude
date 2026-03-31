# Flaude Test Plan

## Quality Gates

Flaude should not launch without:

- replay-safe job orchestration
- end-to-end usage reconciliation
- visible and queryable abuse/audit controls
- workspace admin review controls and step-up-protected suspend/reactivate flows
- a verified database posture that matches the selected deploy mode (`connector` or `private_ip`)
- a verified sandbox ingress posture that matches the worker's network routing

## Test Layers

### Unit

- context budgeting
- token estimation math
- risk scoring
- idempotency hashing
- quota calculations
- command classification
- sandbox path confinement and cleanup manifesting
- notification registration normalization and duplicate-route suppression
- startup timing snapshot derivation

### Integration

- auth refresh and step-up flow
- workspace isolation
- chat turn submission and streaming
- run creation, cancel, resume
- lease-scoped job reclaim and stale-writer rejection
- job inspection and event replay from the API
- usage ledger estimate and settlement
- usage reconciliation views with breakdown and threshold states
- notification and deep-link payload generation
- provider rollout gating and readiness reasons
- notification-device registration and revocation
- notification receipt polling and dead-device revocation
- workspace admin inspection and patch flows
- runtime-posture activation summaries with bounded recent-risk windows and provider readiness counts
- build and deploy artifact manifest creation
- job.updated lifecycle audit events
- artifact store promotion and authenticated artifact reads
- API and worker health payloads reporting `database.connectivityMode`, `database.driver`, and `database.remote`
- deploy-mode validation for `DB_CONNECTIVITY_MODE=connector` and `DB_CONNECTIVITY_MODE=private_ip`
- rollout smoke checks that confirm API VPC connector, worker VPC connector, Cloud SQL posture, and sandbox ingress posture stay aligned
- deploy-script regression checks that verify `PROVIDER_MODE=live` fails closed without managed provider secrets unless `ALLOW_BYOK_ONLY_LIVE_MODE=true`, and that smoke checks enforce the expected provider catalog posture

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
- sandbox service restart with persisted terminal execution state
- sandbox service restart while an execution is still in-flight, expecting a terminal `sandbox_interrupted` failure on the next poll
- reclaimed remote execution where an older worker attempt tries to heartbeat or finalize after lease loss
- remote cancel request where the first `/cancel` dispatch fails and the worker must retry before recording `cancelDispatchedAt`
- provider outage
- live provider mode with zero configured provider secrets
- live provider mode where the provider is credential-ready but intentionally outside `FLAUDE_LIVE_PROVIDER_ALLOWLIST`
- worker VPC `all-traffic` egress without Cloud NAT while live providers are enabled
- partial stream recovery
- run workspace cleanup failure
- path traversal attempts in project files
- Cloud SQL patch race while another update is still running
- private DB / internal sandbox split where only part of the rollout moved to VPC networking

### Mobile E2E

- onboarding
- reconnect after background
- offline draft restore
- Home summary scanability on a phone-sized screen
- Runs selected-job hierarchy and expandable terminal tail
- usage dashboard refresh
- notification deep-link reopen
- notification deep-link reopen without duplicate routing
- real-device notification registration revoke and retry
- chat composer with keyboard open on a small screen
- floating tab bar readability and tap targets across Light, Dark, and Cypherpunk
- long-session runs readability during reconnect and event append
- startup cold-launch calmness plus first tab-switch diagnostics
- provider rollout/operator understanding in More

## Release Evidence

- CI passes on unit, integration, and contract suites
- One end-to-end demo flow passes from onboarding to preview
- Usage reconciliation report shows acceptable drift
- Manual operator drill validates suspend, kill switch, and key revocation

## Current Repo Evidence

- Unit tests cover security helpers and runtime budgeting.
- Unit tests also cover mobile notification routing, token/platform normalization helpers, push receipt handling, worker notification delivery loops, and local artifact-store behavior.
- Mobile unit coverage now explicitly includes rollout-aware provider readiness labels and exact-path notification route resolution.
- Mobile unit coverage now also includes notification registration normalization, duplicate notification route suppression, next-action run copy, and startup timing diagnostics.
- Unit and integration tests now also cover signed managed-vendor dispatch, sandbox-service execution polling, and replay blocking.
- Integration testing covers auth, chat, build, usage reconciliation, notifications, artifact access, step-up gating, deploy controls, workspace-scoped provider catalog behavior, notification-device registration, workspace suspension, workspace admin inspection/update, and job inspection/cancel through the Fastify API and embedded worker loop.
- Integration testing now also covers per-provider live rollout posture, including `rollout_disabled` providers that remain visible but non-callable.
- Integration and worker-layer testing now also covers remote execution resume from durable journal state, monotonic journal patching, stale lease-writer rejection, and the `canceling -> canceled` transition for remote sandbox work.
- Operator rollout coverage now also checks bounded admin risk-event reads and the activation summary returned by `GET /v1/admin/workspaces/:id/runtime-posture`.
- API and worker health endpoints now report database posture, which is required for verifying the private-IP rollout and surfacing it correctly in the mobile control surface.
- GCP deployment scripts now provision VPC networking, private service networking, Cloud SQL posture, and smoke checks for the API/worker/sandbox private path.
- Test helpers in `apps/api/src/test-helpers.ts` keep server lifecycle, auth headers, and retry-wait logic consistent across API suites.
- Workspace-wide `typecheck`, `test`, and `build` are currently passing on the branch after the runtime, execution, mobile, and control-plane integration commits landed together.
- Required release verification should still include the focused package gates: `pnpm --filter @flaude/mobile test`, `pnpm --filter @flaude/mobile typecheck`, `pnpm --filter @flaude/api test`, `pnpm --filter @flaude/runtime test`, and `pnpm build`.
