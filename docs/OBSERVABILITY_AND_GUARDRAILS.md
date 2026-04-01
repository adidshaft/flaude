# Observability And Guardrails

## Operator Questions Flaude Must Answer

- what happened
- in which workspace
- against which project
- in which chat session, terminal session, and job
- through which adapter and executor path
- with which model or runtime
- at what estimated and settled cost
- under which policy or risk decision

## Current Strengths

- job, chat, terminal, usage, and risk events already exist
- runtime health and activation posture already expose meaningful operator truth
- usage entries already preserve pricing metadata

## Current Gaps

- not every failure or replay path is richly attributable across workspace, project, session, and execution journal state
- policy denials, retries, and settlement reversals need stronger event-level coverage
- concurrency and chaos scenarios are still better documented than proven

## Hardening Direction

- enrich audit events and operator-visible payloads with project/session/runtime-path attribution
- tighten failure and policy-denial event coverage
- make budget and usage drift easier to reconstruct after retries and cancellation
- add targeted adversarial tests for duplicate requests, restart recovery, cancel races, and log flooding
