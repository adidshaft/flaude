# ADR-010: Observability, Audit, And Incident Readiness

## Status

Accepted

## Decision

All critical actions must emit structured logs, traces, and audit events keyed by request, workspace, and job identity.

## Rationale

Without consistent observability and audit trails, abuse handling, cost reconciliation, and incident response become guesswork.
