# Flaude Launch Constraints

## MVP Launch Posture

Flaude should launch as a mobile workspace companion for cloud-executed coding and project control. It should not launch as a generic remote computer, cloud shell replacement, or unrestricted hosted browser.

## App Store Risk

### Apple

- High review sensitivity if the app appears to be a generic remote desktop or unrestricted cloud computer.
- Digital goods or subscriptions sold in-app likely require in-app purchase.
- Review-safe scope should emphasize workspace management, AI collaboration, structured runs, previews, and clear job controls.
- Workspace admin controls are allowed when they stay scoped to the user's own workspace or to operator roles and require step-up auth.

### Google Play

- Cloud software and digital services sold in-app generally fall under Play Billing requirements.
- Similar caution applies to unrestricted execution or generic hosted compute positioning.

## Launch-Safe Constraints

- No in-app purchase or upgrade flow in MVP mobile clients.
- Billing and plan changes occur on web/admin surfaces outside the app.
- No unrestricted shell or arbitrary public port exposure.
- No on-device code execution.
- High-risk capabilities stay feature-flagged or operator-gated.
- Notification device registration is launch-safe groundwork; user-facing push success should remain tied to durable provider receipt state, not just send acceptance.
- Live provider traffic should stay gated by runtime readiness metadata, operator-controlled environment mode, and key presence instead of assuming that a visible model is launch-ready.
- Remote sandbox execution should be presented as a separate trust boundary, but not oversold as fully isolated until the executor behind that service is upgraded beyond the current restricted local-process model.

## Deferred Or Gated Features

- Generic remote desktop behavior
- Arbitrary egress networking
- Consumer credit packs sold in app
- Broad deploy-target support without signed artifact flow or shared artifact storage
- Persistent public preview URLs
- Unrestricted worker scale-out without health checks or minimum-instance coverage

## Residual Uncertainty

- App review outcomes are not guaranteed even with careful scope.
- Billing posture may need adjustment if product positioning shifts toward consumer subscriptions.
- Managed sandbox vendor capabilities can materially affect abuse controls and launch readiness.
- The current execution adapter is still a restricted local runner, not a managed microVM sandbox with enforceable outbound allowlists.
- The new sandbox service boundary is launch-safer than worker-local command execution, but it still fails closed on adapter or policy mismatch and should be treated as an interim step, not final isolation posture.

## Current Launch Evidence

- API coverage has been added for auth, chat, build, usage, step-up, provider-key redaction, workspace suspension, idempotency, notifications, and artifact-scoped access.
- API coverage also now includes workspace admin inspection/update, job inspection/cancel, and richer usage reconciliation outputs with metadata.
- The control plane remains the source of truth for user state, budget limits, and operator actions; execution stays behind the server-side job boundary.
- The branch now supports PostgreSQL DSNs for production control-plane state and Google Cloud Storage-backed artifacts for split API/worker deployment.
- Cloud Run deployment scaffolding now exists for separate API, worker, and sandbox services, with signed handoff between worker and sandbox and posture metadata exposed in health checks.
- Current GCP beta posture keeps the sandbox service authenticated but publicly addressable so worker traffic can reach it without a deeper Cloud SQL private-network migration. This is an explicit launch risk and should be narrowed before broader release.
- Provider catalog responses now expose runtime mode, credential source, and readiness reasons so launch-time operator checks can distinguish visible models from live-callable models.
- Notification delivery history now distinguishes `receipt_pending` from `delivered`, which is the minimum launch-safe truthfulness bar for backend-driven push status.
- Workspace-wide `typecheck`, `test`, and `build` should be treated as the current minimum verification bar before a beta deployment.
- Compiled Node runtime verification now includes starting the built API service from `apps/api/dist/index.js`.
- Mobile clients continue to present a workspace companion surface instead of a generic cloud computer, which is the launch-safe posture for App Review.
