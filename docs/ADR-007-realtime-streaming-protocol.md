# ADR-007: Realtime Streaming Protocol

## Status

Accepted

## Decision

Use durable event logs plus realtime streaming channels so mobile clients can reconnect and replay missed updates without duplicating work.

## Rationale

The product must survive app suspension, offline periods, and unreliable carrier networks. Durable events and replayable cursors are safer than ephemeral live-only streams.
