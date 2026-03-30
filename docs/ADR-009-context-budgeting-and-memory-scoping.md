# ADR-009: Context Budgeting And Memory Scoping

## Status

Accepted

## Decision

Adopt explicit context budgeting, compaction rules, and TTL-scoped memory with freshness validation for repo-aware tasks.

## Rationale

Context overflow, stale memory, and token burn are core product risks, not implementation details. They require codified policies.
