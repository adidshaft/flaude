# ADR-002: Control Plane And Execution Plane Separation

## Status

Accepted

## Decision

Keep API/control-plane responsibilities isolated from execution responsibilities. Execution jobs run through a separate worker and adapter layer.

## Rationale

Auth, quotas, secrets, billing, and admin tools must not share the same trust boundary as untrusted sandbox runs, builds, or previews.
