# ADR-006: Sandbox Policy And Egress Controls

## Status

Accepted

## Decision

Execution runs use short-lived sandboxes or equivalent restricted runners with policy-driven command controls, hard resource caps, and default-deny egress.
Execution policy is a first-class contract on each run job and manifest. The control plane declares the requested egress policy, and the execution adapter must either enforce it or fail closed.

## Rationale

The biggest non-provider risk in this product is abuse of compute and network access. Controls need to be built into the execution contract, not bolted on later.
The local MVP runner cannot safely honor host allowlists, so it only accepts `deny_all` egress and rejects allowlist policies with `network_unavailable`. This keeps the API/worker contract honest while preserving a clean seam for a managed sandbox adapter.
`adapterKind` is now a real dispatch boundary. Requesting `managed_vendor` without an explicit adapter implementation fails closed with `adapter_unavailable` instead of silently reusing the local process runner.
