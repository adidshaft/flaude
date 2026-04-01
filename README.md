# Flaude

Flaude is a mobile-first AI workspace for iOS and Android. Users choose providers and models intentionally, chat and code from a phone, run cloud-side terminal sessions, build and preview projects, and monitor usage, limits, and safety controls in real time.

This repository is a production-leaning TypeScript monorepo built around:

- `apps/mobile`: Expo React Native app for the primary user experience.
- `apps/api`: Fastify control plane for auth, workspaces, chat, budgets, notifications, and policy.
- `apps/worker`: isolated execution-plane worker for runs, builds, deploys, and artifact processing.
- `apps/sandbox`: remote execution service for signed worker handoffs.
- `packages/*`: shared contracts, runtime, security, execution, and database packages.

## Product Principles

- No on-device code execution.
- Control plane and execution plane are separate trust boundaries.
- Provider support is capability-driven, not model-string-only.
- Usage limits, quotas, approvals, and auditability are first-class product features.
- Risk is documented explicitly in launch constraints and edge-case registers.

## Quick Start

1. Copy `.env.example` to `.env`.
2. Install dependencies with `pnpm install`.
3. Start the API with `pnpm --filter @flaude/api dev`.
4. Local development defaults to `FLAUDE_ENABLE_EMBEDDED_WORKER=true`, so the API also runs the worker loop against file-backed PGlite.
5. Start the worker separately with `pnpm --filter @flaude/worker dev` only when you are using a shared PostgreSQL DSN and want split-process parity.
6. Start the sandbox service with `pnpm --filter @flaude/sandbox dev` if you want to exercise the remote command path.
7. Start the mobile app with `pnpm --filter @flaude/mobile dev`.

Local development defaults:

- `FLAUDE_DB_URL=./data/flaude-db` uses file-backed PGlite.
- `FLAUDE_ARTIFACT_STORE=local` keeps preview artifacts on local disk.
- `FLAUDE_PROVIDER_MODE=mock` preserves end-to-end chat/build/deploy flows without external spend.
- `FLAUDE_LIVE_PROVIDER_ALLOWLIST` is optional locally. In live mode, the default managed-provider rollout posture is OpenAI-first unless you explicitly override the allowlist.

For a full manual product walkthrough, use [TESTING.md](/Users/amanpandey/projects/flaude/TESTING.md). It includes the supported local embedded-worker setup, mobile testing flow, and the separate split-worker note for PostgreSQL-backed recovery testing.

Current mobile-scope truth docs:

- [docs/MOBILE_RENDERING_AND_WORKDIR_MODEL.md](/Users/amanpandey/projects/flaude/docs/MOBILE_RENDERING_AND_WORKDIR_MODEL.md)
- [docs/PRODUCTION_PUSH_CHECKLIST.md](/Users/amanpandey/projects/flaude/docs/PRODUCTION_PUSH_CHECKLIST.md)

## Production-leaning Dev Path

Flaude now supports a more honest split deployment path:

- PostgreSQL DSNs for the control plane
- deploy-time `DB_CONNECTIVITY_MODE=connector|private_ip` so Cloud SQL socket mode and private-VPC mode are explicit
- Google Cloud Storage-backed artifact serving for API/worker separation
- separate Cloud Run services for `apps/api`, `apps/worker`, and `apps/sandbox`
- build outputs shaped as `dist/index.js` for deployable Node services

GCP helper scripts live in [deploy/gcp/bootstrap.sh](/Users/amanpandey/projects/flaude/deploy/gcp/bootstrap.sh), [deploy/gcp/provision-network.sh](/Users/amanpandey/projects/flaude/deploy/gcp/provision-network.sh), [deploy/gcp/provision-sql.sh](/Users/amanpandey/projects/flaude/deploy/gcp/provision-sql.sh), [deploy/gcp/deploy-sandbox.sh](/Users/amanpandey/projects/flaude/deploy/gcp/deploy-sandbox.sh), [deploy/gcp/deploy-api.sh](/Users/amanpandey/projects/flaude/deploy/gcp/deploy-api.sh), and [deploy/gcp/deploy-worker.sh](/Users/amanpandey/projects/flaude/deploy/gcp/deploy-worker.sh). Copy [deploy/gcp/env.example](/Users/amanpandey/projects/flaude/deploy/gcp/env.example) to `deploy/gcp/.env`, set your project values, and prefer `DB_CONNECTIVITY_MODE=private_ip` together with `SANDBOX_INGRESS=internal` for the safer Cloud Run posture.

Image rollout defaults are now prebuilt-first and digest-pinned. Individual deploy scripts require the requested Artifact Registry tag by default, then resolve that tag to an immutable digest before Cloud Run rollout, which keeps Cloud Build usage predictable and makes rollbacks and smoke checks more reproducible. For repeatable production deploys, build once with [deploy/gcp/build-images.sh](/Users/amanpandey/projects/flaude/deploy/gcp/build-images.sh) and then deploy the services with the same `IMAGE_TAG`. If you intentionally want a deploy command to build first, set `DEPLOY_IMAGE_MODE=build`. If you need an emergency mutable-tag fallback, set `DEPLOY_IMAGE_REFERENCE_MODE=tag`. [deploy/gcp/deploy-all.sh](/Users/amanpandey/projects/flaude/deploy/gcp/deploy-all.sh) remains the convenience path and will build once only if the requested tag is missing.

Live-provider deploys now fail closed by default. `PROVIDER_MODE=live` requires at least one managed provider secret unless you explicitly opt into `ALLOW_BYOK_ONLY_LIVE_MODE=true`, and the smoke test verifies that the deployed provider catalog matches that posture.

Managed live rollout is now staged per provider. `FLAUDE_LIVE_PROVIDER_ALLOWLIST` accepts a comma-separated list such as `openai` or `openai,anthropic`. Providers that remain visible but are intentionally staged off report `rollout_disabled` instead of pretending to be missing or fully ready.

Live-provider deploys now fail fast unless at least one managed provider secret is configured. If the worker uses VPC all-traffic egress for live providers, Cloud NAT must stay enabled so model calls do not silently fail after a healthy-looking deploy.

The Cloud Run smoke test in [deploy/gcp/smoke-test.sh](/Users/amanpandey/projects/flaude/deploy/gcp/smoke-test.sh) now checks more than `/health`: it verifies runtime posture metadata, confirms API/worker network posture when VPC routing is enabled, asserts deployed image-reference posture, checks sandbox IAM/internals, registers a temporary user, verifies `/v1/me`, submits a safe run, and confirms the provider catalog returns runtime mode plus a healthy mock provider path.

## Verification

- `pnpm typecheck`
- `pnpm test`
- `pnpm build`
- `bash -n deploy/gcp/bootstrap.sh deploy/gcp/deploy-sandbox.sh deploy/gcp/deploy-api.sh deploy/gcp/deploy-worker.sh`

## Current State

What is working now:

- mobile shell for workspace, chat, runs, usage, inbox, project detail, and operator settings
- semantic theme-driven UI with Light, Dark, and Cypherpunk modes, shared primitives, and a custom floating tab bar
- mobile-safe chat composition and terminal-native run presentation with bottom-safe action spacing
- calmer Home and Runs surfaces that keep the current focus, next action, and deep detail distinct instead of forcing backend-shaped density
- Project, Usage, and Inbox mobile surfaces that now carry explicit loading, empty, retry, and settlement/reopen posture instead of blank backend-shaped states
- provider-aware chat with BYOK-aware catalog behavior
- staged provider rollout metadata with honest runtime mode, request path, credential source, rollout posture, and live-billing posture
- durable jobs for run, build, deploy, inspection, and cancel flows
- internal usage ledger with estimates, settlement metadata, and reconciliation views
- expired-session handling that clears local auth state, routes back to sign-in cleanly, and keeps the reason visible instead of leaving the app in a silent failure loop
- workspace switching that clears stale project/run/usage/provider query state and re-syncs current-device notification posture for the newly selected workspace
- step-up auth, risk events, workspace suspension, and editable operator/admin controls
- exact-path notification routing, durable delivery history, Expo-based push registration posture, dead-token revocation recovery, and duplicate-tap suppression
- local or GCS artifact storage behind authenticated preview routes
- Cloud Run deployment scaffold for API, worker, and sandbox
- signed remote sandbox handoff plus runtime posture visibility in mobile and health endpoints
- lightweight mobile startup diagnostics that record boot readiness and first-focus timing for primary tabs without adding a heavy profiler dependency

What is still intentionally incomplete:

- managed microVM-grade sandbox integration with real egress allowlists
- native APNs/FCM delivery beyond the current Expo-based beta path
- invoice-grade billing reconciliation against provider exports
- production database/queue/storage provisioning in this repo by default
- true offline mutation queueing for mobile; the current posture is explicit retry/reconnect handling, not background write replay
- broader cross-device session management beyond the current per-device session, sign-out, and notification-device controls

The implementation now supports a real remote execution-service boundary, but the sandbox service still uses a restricted local-process executor under the hood. That is safer and more honest than worker-local execution, but it is not yet equivalent to a managed microVM sandbox with enforceable outbound allowlists.
