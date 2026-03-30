# Flaude

Flaude is a mobile-first AI workspace for iOS and Android. Users choose providers and models intentionally, chat and code from a phone, run cloud-side terminal sessions, build and preview projects, and monitor usage, limits, and safety controls in real time.

This repository is a greenfield MVP monorepo built around:

- `apps/mobile`: Expo React Native app for the primary user experience.
- `apps/api`: Fastify control plane for auth, workspaces, chat, budgets, notifications, and policy.
- `apps/worker`: isolated execution-plane worker for runs, builds, deploys, and artifact processing.
- `packages/*`: shared contracts, runtime, security, execution, and database packages.

## MVP Principles

- No on-device code execution.
- Control plane and execution plane are separate trust boundaries.
- Provider support is capability-driven, not model-string-only.
- Usage limits, quotas, approvals, and auditability are first-class product features.
- Risk is documented explicitly in launch constraints and edge-case registers.

## Quick Start

1. Copy `.env.example` to `.env`.
2. Install dependencies with `pnpm install`.
3. Start the API with `pnpm --filter @flaude/api dev`.
4. Start the worker separately with `pnpm --filter @flaude/worker dev`, or leave `FLAUDE_ENABLE_EMBEDDED_WORKER=true` for a single-process local loop.
5. Start the mobile app with `pnpm --filter @flaude/mobile dev`.

Local development defaults:

- `FLAUDE_DB_URL=./data/flaude-db` uses file-backed PGlite.
- `FLAUDE_ARTIFACT_STORE=local` keeps preview artifacts on local disk.
- `FLAUDE_PROVIDER_MODE=mock` preserves end-to-end chat/build/deploy flows without external spend.

## Production-leaning Dev Path

Flaude now supports a more honest split deployment path:

- PostgreSQL DSNs for the control plane
- Google Cloud Storage-backed artifact serving for API/worker separation
- separate Cloud Run services for `apps/api` and `apps/worker`
- build outputs shaped as `dist/index.js` for deployable Node services

GCP helper scripts live in [deploy/gcp/bootstrap.sh](/Users/amanpandey/projects/flaude/deploy/gcp/bootstrap.sh), [deploy/gcp/deploy-api.sh](/Users/amanpandey/projects/flaude/deploy/gcp/deploy-api.sh), and [deploy/gcp/deploy-worker.sh](/Users/amanpandey/projects/flaude/deploy/gcp/deploy-worker.sh). Copy [deploy/gcp/env.example](/Users/amanpandey/projects/flaude/deploy/gcp/env.example) to `deploy/gcp/.env`, set your project values, run bootstrap, then deploy API and worker.

The Cloud Run smoke test in [deploy/gcp/smoke-test.sh](/Users/amanpandey/projects/flaude/deploy/gcp/smoke-test.sh) now checks more than `/health`: it registers a temporary user, verifies `/v1/me`, and confirms the provider catalog returns runtime mode plus a healthy mock provider path.

## Verification

- `pnpm typecheck`
- `pnpm test`
- `pnpm build`
- `bash -n deploy/gcp/bootstrap.sh deploy/gcp/deploy-api.sh deploy/gcp/deploy-worker.sh`

## Current State

What is working now:

- mobile shell for workspace, chat, runs, usage, inbox, project detail, and operator settings
- provider-aware chat with BYOK-aware catalog behavior
- durable jobs for run, build, deploy, inspection, and cancel flows
- internal usage ledger with estimates, settlement metadata, and reconciliation views
- step-up auth, risk events, workspace suspension, and editable operator/admin controls
- local or GCS artifact storage behind authenticated preview routes
- Cloud Run deployment scaffold for API and worker

What is still intentionally incomplete:

- managed sandbox vendor integration with real egress allowlists
- production push delivery through APNs/FCM
- invoice-grade billing reconciliation against provider exports
- production database/queue/storage provisioning in this repo by default

The implementation still defaults to local development adapters for storage and execution while preserving production-oriented boundaries for Postgres, managed sandbox vendors, and object storage.
