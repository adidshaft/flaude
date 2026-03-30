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

## Verification

- `pnpm typecheck`
- `pnpm test`
- `pnpm build`

The initial implementation defaults to local development adapters for storage and execution while preserving production-oriented boundaries for Postgres, managed sandbox vendors, and object storage.
