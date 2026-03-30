# ADR-006: Sandbox Policy And Egress Controls

## Status

Accepted

## Decision

Execution runs use short-lived sandboxes or equivalent restricted runners with policy-driven command controls, hard resource caps, and default-deny egress.

## Rationale

The biggest non-provider risk in this product is abuse of compute and network access. Controls need to be built into the execution contract, not bolted on later.
