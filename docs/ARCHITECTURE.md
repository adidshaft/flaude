# Flaude Architecture

## Reality Check

The repository started empty. The implementation is therefore greenfield, with architecture optimized for delivery speed, explicit trust boundaries, and launch-safe scope. Production assumptions use Postgres, Redis-equivalent job delivery, and object storage for artifacts. Local development uses file-backed adapters where necessary, but preserves the same control-plane and execution-plane boundaries.

## Topology

```mermaid
flowchart TD
  Mobile["Expo Mobile App"] --> API["Fastify Control Plane"]
  API --> DB["System of Record"]
  API --> Ledger["Usage Ledger"]
  API --> Realtime["Realtime Event Bus"]
  API --> Policy["Policy + Quota Engine"]
  API --> Worker["Execution Worker"]
  Worker --> Sandbox["Sandbox Adapter"]
  Worker --> Artifacts["Artifact Storage"]
  Worker --> Providers["AI Provider Adapters"]
  API --> Notifications["Inbox + Push State"]
```

## Trust Boundaries

### Control Plane

- Auth, tenancy, workspace/project metadata
- Budget enforcement and usage ledger
- Request validation, idempotency, policy, approvals
- Notifications, audit trail, operator controls
- Workspace admin controls for suspension, reactivation, and budget/token cap changes

### Execution Plane

- Terminal commands
- Builds and deploys
- Artifact generation
- Preview creation
- Provider/tool side effects

The execution plane is untrusted. It does not receive direct database access, long-lived secrets, or tenant-global privileges.

## Monorepo Layout

- `apps/mobile`: Expo app with reconnect-safe, mobile-first workflows.
- `apps/api`: Fastify control plane.
- `apps/worker`: job worker and execution orchestrator.
- `packages/contracts`: shared schemas and event envelopes.
- `packages/db`: schema, repositories, and storage interfaces.
- `packages/runtime`: provider abstraction, context engine, memory policies, usage reconciliation.
- `packages/execution`: sandbox/build/deploy adapters and run lifecycle orchestration.
- `packages/security`: quotas, idempotency, risk scoring, redaction, and policy helpers.
- `packages/storage`: artifact storage adapters for local disk and Google Cloud Storage.

## Current Repo Implementation

- The control plane is implemented in `apps/api` with Fastify routes for auth, workspaces, projects, chat, runs, builds, deploys, usage, notifications, provider keys, artifacts, and operator actions.
- The control plane now also exposes workspace admin workspace inspection, patch, and suspend endpoints, plus job inspection and cancel endpoints for active work.
- The execution plane is implemented as shared orchestration plus a worker entrypoint in `apps/worker`. Local development defaults to an embedded worker loop inside the API for simplicity; production can run the worker as a separate Cloud Run service with its own health endpoint, minimum instance floor, and CPU kept allocated so the polling loop remains live even when no requests are in flight.
- Durable data now supports both file-backed PGlite for local development and PostgreSQL DSNs for production control-plane deployment.
- Artifact storage now supports both local disk and Google Cloud Storage. Execution still uses local scratch space for short-lived workspaces, but completed previews and deploy artifacts can be promoted into shared object storage so API and worker do not need the same filesystem.
- Usage reporting now exposes estimated versus settled cost, reconciliation drift, category breakdowns, and live thresholds so mobile surfaces can show budget posture instead of a single opaque total.
- Notification-device records are persisted per user and device, with revocation support, workspace scoping, Expo-token registration, and receipt-aware delivery tracking.
- The mobile client is implemented in `apps/mobile` with Expo Router tabs for Home, Chat, Runs, Usage, Inbox, and More, plus a project detail screen for files, preview, build, and deploy actions.
- Current execution uses a restricted local process runner plus static preview artifact generation. The adapter boundary is preserved so a managed sandbox vendor can replace the local runner later.
- Run jobs now carry an explicit execution policy from API to worker to manifest, including egress mode and allowed-host metadata. The local runner only accepts `deny_all`; any allowlist request fails closed until a managed adapter can enforce it.
- The execution package now dispatches by adapter kind. `managed_vendor` must be wired explicitly; otherwise the run fails closed instead of falling back to the local process runner.

## Core Runtime Model

### Durable Objects

- users
- sessions
- devices
- workspaces
- memberships
- projects
- chats
- messages
- runs
- job events
- artifacts
- usage ledger entries
- risk events
- approvals
- notifications

### Eventing

All long-running operations append structured events with sequence numbers before broadcasting them. Clients rehydrate from durable records rather than fragile local state.

### Control Surfaces

- `GET /v1/jobs/:id` and `POST /v1/jobs/:id/cancel` let the app inspect or stop a job without depending on local client state.
- `GET /v1/usage/live` returns a reconciliation view with summary, breakdown, thresholds, and ledger metadata.
- `GET /v1/admin/workspaces/:id` and `PATCH /v1/admin/workspaces/:id` support workspace-level operator review, cap changes, and suspend/reactivate flows.
- `GET /v1/devices/notifications` and `POST /v1/devices/notifications` establish the device registry needed for push delivery and deep-link recovery.
- `GET /v1/notification-deliveries` exposes durable delivery history, including `receipt_pending` state so the phone does not claim success before the provider confirms delivery.

### Provider Runtime

- Capability discovery per model/provider
- Explicit context budgeting
- Memory scopes with TTLs and freshness validation
- Estimated token usage before submission
- Settled usage reconciliation after completion

## Mobile Strategy

- Backend is the source of truth.
- Client keeps a durable local projection for drafts and reconnect hints.
- Deep links and notifications reopen the exact task context.
- All mutations use idempotency keys.

## Safety Model

- Default-deny network posture for execution.
- Execution policy is explicit and auditable per run. The local runner records `adapterKind` and `executionPolicy` in the run manifest instead of silently assuming network behavior.
- Push delivery is a two-stage contract: send acceptance may transition to `receipt_pending`, and only a final provider receipt moves a delivery to `delivered`.
- Hard limits on CPU, RAM, disk, wall time, subprocess count, and log volume.
- Step-up auth for secrets, billing changes, destructive actions, and high-spend workflows.
- Audit logging and operator kill-switch support.

## Managed Service Bias

Recommended production stack:

- Postgres: Cloud SQL, Neon/Supabase, or equivalent
- Queue/durable workflow: store-backed worker polling for MVP, then BullMQ or equivalent managed workflow if queue pressure grows
- Artifact storage: Google Cloud Storage or S3-compatible provider
- API and worker runtime: Cloud Run services with the worker kept warm via `min-instances` and `no-cpu-throttling`
- WAF/rate limiting: Cloudflare or equivalent
- Sandbox provider: E2B or Daytona behind an adapter boundary

### Current Deployment Assumption

- Production-ish local parity is achieved with PGlite and the embedded worker loop.
- Cloud Run deployment is scaffolded for split API and worker services, with GCS-backed artifacts and PostgreSQL DSN support available when a managed environment is used.
- The branch does not yet include a full managed sandbox vendor integration, so execution isolation remains intentionally conservative in the local runner.
- The branch now includes an explicit notification worker module with receipt polling and dead-token revocation, but push status should still be treated as advisory until provider receipts are durably recorded.

Local development keeps these interfaces but falls back to file-backed adapters and a restricted process sandbox.
