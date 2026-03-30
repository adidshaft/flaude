# Flaude Product Spec

## Mission

Build a mobile-first AI workspace where a user can choose models and providers intentionally, collaborate with AI from a phone, run cloud-side terminal commands, preview and build projects, and stay inside explicit usage, cost, and safety limits.

## Product Positioning

Flaude is a cloud execution workspace operated from a phone. It is not a remote desktop, unrestricted cloud PC, or on-device coding environment. The UX should feel close to a modern coding assistant workflow, but optimized for interruption, reconnect, and one-handed control.

## Primary Users

- Solo builders who want to code from a phone.
- Founders/operators who need lightweight project control while away from a laptop.
- Teams that need a managed mobile control surface for AI-assisted tasks and cloud builds.

## MVP Goals

- Let a user choose provider and model per chat or task.
- Stream chat output, logs, run state, and usage updates live.
- Keep execution in isolated cloud-style runners, never on-device.
- Provide durable job history and reconnect-safe state after backgrounding or app kill.
- Enforce hard spend limits, daily token caps, policy blocks, and approval flows.
- Expose costs, quotas, and safety restrictions clearly rather than hiding them.
- Surface job inspection, job cancel, workspace admin review, and notification-device management from the phone.

## Non-Goals

- Generic remote desktop or unrestricted cloud shell.
- Unlimited networking or unrestricted compute.
- Fully symmetric provider support at launch.
- Hidden or hand-waved safety, billing, or app-review risk.

## Required Surfaces

- Onboarding and auth
- Workspace and project list
- Chat/composer with provider/model picker
- Files and repo browser
- Runs and terminal logs
- Preview, build, and deploy view
- Usage and budget dashboard
- Secrets and provider settings
- Inbox/notifications
- Admin/operator controls
- Workspace detail and admin controls for limits, suspension, and reactivation

## Functional Scope

### Chats

- Create durable chat sessions per workspace/project.
- Pick provider and model intentionally per session or turn.
- Support streamed assistant output, tool approvals, and structured errors.
- Preserve resumable state across retries and reconnects.

### Execution

- Submit terminal, build, and deploy jobs as durable operations.
- Run jobs in isolated execution contexts with policy checks and resource caps.
- Stream logs and status updates with replay-safe event sequencing.
- Produce artifacts and preview links that remain scoped and time-bounded.
- Inspect active and completed jobs, and allow cancel where the job state still permits it.

### Usage and Billing

- Maintain an internal ledger for estimated and settled cost.
- Enforce daily user and workspace limits, soft warnings, and hard stops.
- Attribute usage by provider, model, job type, and workspace.
- Support BYOK and platform-managed credentials with clear separation.
- Show reconciliation metadata, settlement source, and live threshold posture in the mobile dashboard.

### Safety

- Apply quotas across user, device, IP, workspace, provider key, concurrency, spend, and egress.
- Require explicit approval for destructive, privileged, or expensive actions.
- Provide audit trails, kill switch controls, step-up auth, and tenant suspension.
- Keep operator and workspace-owner privilege boundaries explicit in the API and UI.

## Launch-Safe MVP Scope

- First-class providers: OpenAI-compatible, Anthropic, Gemini, plus a local mock provider for testing.
- Local development execution adapter with production-oriented policy constraints.
- Preview support for static and artifact-based projects first; complex framework deploys are deferred behind adapters.
- Mobile billing and plan changes remain outside the app until app-store policy risk is resolved.
- Notification-device registration is in place, but full production push delivery remains a staged launch item.
- Cloud Run, GCS, and PostgreSQL deployment support is scaffolded, but managed sandbox replacement for the local runner remains deferred.

## Success Metrics

- Median chat turn starts streaming in under 2 seconds in normal conditions.
- A backgrounded run can be resumed with no duplicate job submission.
- Cost estimates and settled totals stay within an acceptable reconciliation band.
- Policy-blocked actions explain why they were blocked and what the user can do next.
