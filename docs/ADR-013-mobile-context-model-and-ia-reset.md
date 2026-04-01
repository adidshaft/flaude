# ADR-013: Mobile Context Model And IA Reset

## Status

Accepted

## Context

Flaude grew from a credible MVP companion into a broader mobile workspace, but the app IA lagged behind the product shape:

- `Projects` lived inside `More`
- `Runs` remained the canonical route name even as the product direction moved toward `Terminal`
- project/thread/job selection was largely screen-local
- chat drafts were too coarse for real workspace context switching

The result was functional but stressful mobile navigation.

## Decision

Introduce a shared mobile context layer and reset the top-level IA to:

- `Home`
- `Chat`
- `Terminal`
- `Projects`
- `Usage`
- `More`

Keep legacy routes such as `/(tabs)/runs` alive for deep-link compatibility, but treat them as compatibility input, not canonical product output.

## Consequences

### Positive

- current context is visible on major work surfaces
- project/thread switching is reusable instead of screen-local
- new IA better matches the product promise of a mobile AI workspace
- legacy notification and route payloads continue to function

### Negative

- there is short-term duplication while hidden legacy routes remain
- terminal is still backed by durable jobs rather than first-class terminal sessions
- workspace switching logic still needs broader cross-surface polishing in later phases

## Follow-On Work

- phase 11: deepen chat workbench behavior
- phase 12-13: introduce real terminal session/tab entities
- phase 14+: expand the Projects workbench into a stronger mobile IDE surface
