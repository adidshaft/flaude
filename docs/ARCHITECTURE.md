# Flaude Architecture

## Reality Check

The repository already supports the Flaude MVP end to end. The current architecture work is therefore refinement and hardening work on top of a functioning baseline, not greenfield exploration. Production assumptions use Postgres, Redis-equivalent job delivery, and object storage for artifacts. Local development uses file-backed adapters where necessary, but preserves the same control-plane and execution-plane boundaries.

## Topology

```mermaid
flowchart TD
  Mobile["Expo Mobile App"] --> API["Fastify Control Plane"]
  API --> DB["System of Record"]
  API --> Ledger["Usage Ledger"]
  API --> Realtime["Realtime Event Bus"]
  API --> Policy["Policy + Quota Engine"]
  API --> Worker["Execution Worker"]
  Worker --> SandboxService["Remote Sandbox Service"]
  SandboxService --> Sandbox["Execution Adapter / Executor"]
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
- `apps/sandbox`: remote execution service for signed command handoff.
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
- The worker now claims jobs with explicit leases instead of a fire-and-forget queue transition. Queued jobs move to `running` when first claimed, expired remote `running` or `canceling` jobs can be reclaimed safely, and lease heartbeat metadata (`leaseOwner`, `leaseExpiresAt`, `lastHeartbeatAt`, `attemptCount`) stays on the job record for operator diagnosis and retry control.
- Claim-sensitive writes now use compare-and-swap style guards. Remote execution journal patches and terminal job updates only apply when the same `leaseOwner` and `attemptCount` still own the claim, which prevents an older worker attempt from overwriting a reclaimed job after restart or lease expiry.
- Remote command execution now has a first-class service boundary in `apps/sandbox`. The worker signs requests to the sandbox service, attaches a Cloud Run identity token when the target is a private `run.app` service, routes traffic through a serverless VPC path when the sandbox remains internal-only, the sandbox verifies timestamped nonces before execution, persists execution state under its own storage root, and the worker polls durable execution state instead of executing untrusted commands inline.
- Remote sandbox jobs now persist a control-plane `remoteExecution` journal on the job payload. That journal records acceptance, remote execution id, cursor, poll timestamps, remote status, and cancel handoff timing so the worker can resume polling after process loss without blindly replaying a command.
- Durable data now supports both file-backed PGlite for local development and PostgreSQL DSNs for production control-plane deployment.
- Artifact storage now supports both local disk and Google Cloud Storage. Execution still uses local scratch space for short-lived workspaces, but completed previews and deploy artifacts can be promoted into shared object storage so API and worker do not need the same filesystem.
- Usage reporting now exposes estimated versus settled cost, reconciliation drift, category breakdowns, and live thresholds so mobile surfaces can show budget posture instead of a single opaque total.
- Notification-device records are persisted per user and device, with revocation support, workspace scoping, Expo-token registration, and receipt-aware delivery tracking.
- Notification payloads now use a canonical route contract. When the backend can provide an exact `path`, the mobile client reopens that exact context; otherwise it falls back through typed entity and screen routing. Mobile routing also strips sensitive query params and suppresses duplicate reopen attempts so foreground/background/cold-start taps do not stack the same route twice.
- The mobile client is implemented in `apps/mobile` with Expo Router tabs for Home, Chat, Terminal, Projects, Usage, and More, plus hidden compatibility routes for legacy `runs` and `inbox` links and a project detail screen for files, preview, build, and deploy actions.
- The mobile shell uses a semantic theme-token system with Light, Dark, and Cypherpunk modes, shared primitives, and a custom floating tab bar. High-frequency actions are padded against the tab bar and keyboard through shared bottom-safe layout primitives instead of screen-local spacing hacks.
- The mobile shell now keeps workspace-scoped selection state for project, chat thread, and terminal watch context. Screens sanitize those selections against durable overview payloads instead of trusting stale local ids.
- The control plane now exposes first-class terminal session records. Each session carries workspace scope, optional project scope, durable title/status metadata, the active job pointer, and replay-safe event history.
- Terminal command acceptance now reserves the durable session record before the job is queued, which closes the older overlap race and enforces one active command per tab at the session layer.
- The mobile `Terminal` surface is now session-first rather than watched-job first. Users can create, rename, switch, and archive durable tabs, and the screen rebuilds state from terminal-session detail, events, and linked jobs after reconnect.
- Shared work-context cards and selector sheets are now the preferred mobile context-switching pattern across Chat, Terminal, Projects, and Project detail.
- The Home surface is summary-first rather than backend-shaped. “What matters now” is rendered separately from deeper project, inbox, and run context so the first screenful stays calm on a phone.
- The Project, Usage, and Inbox surfaces now share explicit screen-state handling for loading, retry, unavailable, and empty conditions. The goal is to keep mobile truth readable under poor connectivity instead of falling into ambiguous blanks.
- Project detail now restores selected-file context, recent file paths, and local unsaved file drafts from mobile storage scoped by workspace + project. Refetches prune deleted paths but do not overwrite a local draft just because the server snapshot changed underneath it.
- Mobile auth expiry now clears local session state and routes back through sign-in with a visible session notice. The app no longer relies on a still-mounted tab shell after refresh failure to communicate that the session is dead.
- Workspace switching is treated as a control-plane context change, not a cosmetic preference. The mobile shell clears workspace-scoped query state, resets route-local assumptions, and re-syncs current-device notification registration against the newly selected workspace before the next operator action.
- Project preview posture is derived from the durable project record plus recent project jobs. The mobile client does not claim preview readiness, build completion, or deploy readiness from local optimism alone.
- The current artifact pipeline is split by project type. `website` projects support preview/deploy artifacts, `cloud-service` projects support package artifacts, and `mobile-app` remains fail-closed for build/deploy.
- Mobile startup and tab behavior now record lightweight timing marks in-process. The root layout waits for both session hydration and font readiness before declaring the app ready, and More exposes the current-session boot and first-focus timings so performance decisions can use evidence instead of intuition.
- Current execution still defaults to a restricted local process runner, but the sandbox service now also exposes a real managed-isolated executor path when explicit Vercel Sandbox credentials are configured.
- Run jobs now carry an explicit execution policy from API to worker to manifest, including egress mode and allowed-host metadata. The local runner only accepts `deny_all`; any allowlist request fails closed until a managed adapter can enforce it.
- The execution package now dispatches by adapter kind. `managed_vendor` must be wired explicitly; otherwise the run fails closed instead of falling back to the local process runner.
- Managed-vendor execution now means “worker uses the remote sandbox service.” The service still reports its actual executor kind separately so the product can say “remote service, local-process executor” instead of collapsing those into one label.
- The current GCP beta keeps sandbox authentication strict but ingress broader than the final target. The repo now includes the VPC-connector path needed for private-only ingress, but Cloud SQL private connectivity remains the missing companion change before that posture can become the default.
- The rollout now supports two database connectivity modes: `connector` for Cloud SQL Auth Proxy/socket-based access and `private_ip` for VPC-routed TCP access. The code path is the same; the deploy-time posture decides how `FLAUDE_DB_URL` is constructed and whether the API and worker use a serverless VPC connector.
- When `DB_CONNECTIVITY_MODE=private_ip`, the control plane and worker should both be VPC-connected, Cloud SQL should use a private service connection on the Flaude VPC, and the sandbox can be switched to `SANDBOX_INGRESS=internal` without depending on the old socket path.
- Cloud SQL updates are eventually consistent. The deploy scripts now wait for instance idle state before patching, because private-IP migration can fail with a 409 if another SQL operation is still in flight.

## Core Runtime Model

### Durable Objects

- users
- sessions
- devices
- workspaces
- memberships
- projects
- terminal_sessions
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

Terminal sessions now follow the same rule. `terminal.command_accepted`, `terminal.output`, `terminal.command_finished`, and `terminal.session_updated` events are durable replay input, not just transient socket noise.

Route compatibility is treated similarly: old deep links and notification payloads may still arrive with legacy paths, but the client canonicalizes them before duplicate-detection or navigation decisions.

Job cancellation is intentionally two-stage for sandbox work. `POST /v1/jobs/:id/cancel` moves a live sandbox job into `canceling` and appends `job.cancel_requested`; only the worker's eventual remote confirmation moves the job into the terminal `canceled` state and appends `job.canceled`. Queued jobs can still be canceled synchronously because no execution side effects have started yet.

### Control Surfaces

- `GET /v1/jobs/:id` and `POST /v1/jobs/:id/cancel` let the app inspect or stop a job without depending on local client state.
- `GET /v1/terminal/sessions`, `POST /v1/terminal/sessions`, `GET /v1/terminal/sessions/:id`, `PATCH /v1/terminal/sessions/:id`, `POST /v1/terminal/sessions/:id/archive`, `POST /v1/terminal/sessions/:id/commands`, and `GET /v1/terminal/sessions/:id/events` provide the durable terminal-tab lifecycle.
- Job inspection now exposes enough state for recovery-aware UX: `status=canceling`, payload `cancelRequestedAt`, and remote execution journal metadata can all be rendered from the durable job record after reconnect or worker restart.
- `GET /v1/usage/live` returns a reconciliation view with summary, breakdown, thresholds, and ledger metadata.
- `GET /v1/admin/workspaces/:id` and `PATCH /v1/admin/workspaces/:id` support workspace-level operator review, cap changes, and suspend/reactivate flows.
- `GET /v1/devices/notifications` and `POST /v1/devices/notifications` establish the device registry needed for push delivery and deep-link recovery.
- `GET /v1/notification-deliveries` exposes durable delivery history, including `receipt_pending` state so the phone does not claim success before the provider confirms delivery.
- Notification-device state in the mobile client is explicit about `permission_denied`, `unavailable`, `syncing`, `registered`, `failed`, `revoked`, and workspace `mismatch` cases so the app does not imply silent success.
- The mobile client also exposes an explicit retry path for current-device notification registration so dead-token revocation or backend/device mismatch can recover without a full sign-out cycle.
- `GET /health`, worker `/healthz`, and sandbox `/healthz` expose runtime posture metadata so operators can distinguish worker configuration from sandbox-service readiness. The health payload now also reports database connectivity mode, driver, and remote/local posture so the UI can tell `connector` from `private_ip` instead of inferring from deploy logs.

### Provider Runtime

- Capability discovery per model/provider
- Staged per-provider rollout gating on top of global `mock` versus `live` mode
- Explicit context budgeting
- Memory scopes with TTLs and freshness validation
- Estimated token usage before submission
- Settled usage reconciliation after completion

When `FLAUDE_PROVIDER_MODE=live`, the provider catalog still fails closed. A provider can be visible but intentionally not callable when it is outside `FLAUDE_LIVE_PROVIDER_ALLOWLIST`; that posture surfaces as `rolloutEnabled=false` and `reasonCode=rollout_disabled` rather than being flattened into a generic disabled state.

The mobile operator surface renders that provider posture as multiple separate truths instead of one synthetic readiness flag: runtime mode, rollout posture, credential posture, request path, callable-now state, and billing posture. That prevents staged providers, BYOK-only providers, and mock-only providers from being interpreted as equivalent.

## Mobile Strategy

- Backend is the source of truth.
- Client keeps a durable local projection for drafts and reconnect hints.
- Terminal command drafts are scoped by workspace + project + terminal session so mobile recovery matches the user’s mental model of “this tab”.
- Project file drafts and recent-file recovery are scoped by workspace + project so reopening project detail restores context without assuming file bodies were preloaded.
- Deep links and notifications reopen the exact task context when the backend provides `path`, then invalidate related queries before routing so the reopened screen fetches durable truth immediately.
- All mutations use idempotency keys.

## Safety Model

- Default-deny network posture for execution.
- Execution policy is explicit and auditable per run. The local runner records `adapterKind` and `executionPolicy` in the run manifest instead of silently assuming network behavior.
- Worker-to-sandbox execution requests are HMAC-signed with timestamp and nonce validation. Replay or signature mismatches fail closed before a command is materialized.
- The private sandbox target is internal-only, but only after the worker is on the VPC connector and Cloud SQL has moved to private IP. The repo intentionally fails closed if those posture pieces drift apart.
- Push delivery is a two-stage contract: send acceptance may transition to `receipt_pending`, and only a final provider receipt moves a delivery to `delivered`.
- Hard limits on CPU, RAM, disk, wall time, subprocess count, and log volume.
- Step-up auth for secrets, billing changes, destructive actions, and high-spend workflows.
- Audit logging and operator kill-switch support.

## Managed Service Bias

Recommended production stack:

- Postgres: Cloud SQL, Neon/Supabase, or equivalent
- Queue/durable workflow: store-backed worker polling for MVP, then BullMQ or equivalent managed workflow if queue pressure grows
- Artifact storage: Google Cloud Storage or S3-compatible provider
- API, worker, and sandbox runtime: Cloud Run services with the worker kept warm via `min-instances` and `no-cpu-throttling`, and the sandbox kept internal-only
- WAF/rate limiting: Cloudflare or equivalent
- Sandbox provider: Vercel Sandbox is the currently integrated managed path, and alternate vendors can still sit behind the adapter boundary later

### Current Deployment Assumption

- Production-ish local parity is achieved with PGlite and the embedded worker loop.
- Cloud Run deployment is scaffolded for split API and worker services, with GCS-backed artifacts and PostgreSQL DSN support available when a managed environment is used.
- The branch now includes a separate sandbox service boundary. In the current private rollout, the service is deployed as an internal Cloud Run service behind the worker VPC path. That service can run either a restricted local-process executor or a credential-gated managed-isolated executor, and product language must surface which one is active.
- The Cloud SQL posture is now explicit. `DB_CONNECTIVITY_MODE=connector` keeps the old socket/Cloud SQL connector path; `DB_CONNECTIVITY_MODE=private_ip` switches the worker and API onto VPC-routed Postgres with a private service connection and should be treated as the safer internal-launch target.
- The branch now includes an explicit notification worker module with receipt polling and dead-token revocation, but push status should still be treated as advisory until provider receipts are durably recorded.
- The current beta push path is Expo-only. Native APNs/FCM abstraction remains deferred.

Local development keeps these interfaces but falls back to file-backed adapters and a restricted process sandbox.
