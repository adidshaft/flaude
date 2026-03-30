# ADR-001: Monorepo And Package Boundaries

## Status

Accepted

## Decision

Use a `pnpm` + `turbo` TypeScript monorepo with separate mobile, API, and worker apps plus narrowly scoped shared packages.

## Rationale

The product spans mobile UX, provider runtime, control-plane APIs, and an isolated execution plane. A monorepo keeps contracts aligned while explicit package boundaries prevent accidental trust-boundary collapse.
