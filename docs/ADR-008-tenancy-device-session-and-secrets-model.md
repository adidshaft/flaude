# ADR-008: Tenancy, Device Sessions, And Secrets

## Status

Accepted

## Decision

Model workspace tenancy explicitly across database rows, event streams, artifacts, and sessions, with device-aware refresh rotation and step-up auth for sensitive actions.

## Rationale

Multi-tenant leakage and session abuse are existential risks for a mobile-first execution product, so scope and freshness must be explicit everywhere.
