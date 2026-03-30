# ADR-004: Usage Ledger And Budget Enforcement

## Status

Accepted

## Decision

Maintain an internal usage ledger for estimated and settled spend, with hard enforcement at the control plane before expensive actions are queued.

## Rationale

Provider dashboards alone do not support replay safety, user-visible daily limits, or deterministic reconciliation across retries and mixed spend sources.
