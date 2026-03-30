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
- The execution plane is implemented as shared orchestration plus a worker entrypoint in `apps/worker`. Local development defaults to an embedded worker loop inside the API for simplicity; production can run the worker as a separate Cloud Run service with its own health endpoint and minimum instance floor.
- Durable data now supports both file-backed PGlite for local development and PostgreSQL DSNs for production control-plane deployment.
- Artifact storage now supports both local disk and Google Cloud Storage. Execution still uses local scratch space for short-lived workspaces, but completed previews and deploy artifacts can be promoted into shared object storage so API and worker do not need the same filesystem.
- The mobile client is implemented in `apps/mobile` with Expo Router tabs for Home, Chat, Runs, Usage, Inbox, and More, plus a project detail screen for files, preview, build, and deploy actions.
- Current execution uses a restricted local process runner plus static preview artifact generation. The adapter boundary is preserved so a managed sandbox vendor can replace the local runner later.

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
- Hard limits on CPU, RAM, disk, wall time, subprocess count, and log volume.
- Step-up auth for secrets, billing changes, destructive actions, and high-spend workflows.
- Audit logging and operator kill-switch support.

## Managed Service Bias

Recommended production stack:

- Postgres: Cloud SQL, Neon/Supabase, or equivalent
- Queue/durable workflow: BullMQ plus Postgres job state, or equivalent managed workflow
- Artifact storage: Google Cloud Storage or S3-compatible provider
- API and worker runtime: Cloud Run services with the worker kept warm via `min-instances`
- WAF/rate limiting: Cloudflare or equivalent
- Sandbox provider: E2B or Daytona behind an adapter boundary

Local development keeps these interfaces but falls back to file-backed adapters and a restricted process sandbox.
