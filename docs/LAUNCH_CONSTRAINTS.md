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
- No UI claim that the mobile `Terminal` is already a true PTY or unrestricted remote shell. The current truth is durable terminal sessions with command replay, one active command per tab, and only executor-scoped line input on supported jobs.
- No UI claim that `Build preview` or `Deploy artifact` applies to every project type. The current mobile artifact pipeline supports website preview/deploy flows and cloud-service package artifacts, while `mobile-app` remains unsupported.
- No on-device code execution.
- High-risk capabilities stay feature-flagged or operator-gated.
- Notification device registration is launch-safe groundwork; user-facing push success should remain tied to durable provider receipt state, not just send acceptance.
- The current push path is Expo-only beta infrastructure. It is launch-safe for scoped notification delivery, but it is not yet a native APNs/FCM abstraction layer.
- Live provider traffic should stay gated by runtime readiness metadata, operator-controlled environment mode, and key presence instead of assuming that a visible model is launch-ready.
- Managed-provider live traffic should also stay behind the per-provider rollout allowlist. Visibility in the catalog is not the same thing as launch approval.
- Remote sandbox execution should be presented as a separate trust boundary, but not oversold as fully isolated unless the active executor is the managed-isolated path rather than the remote service's local-process executor.
- The private-launch target is `DB_CONNECTIVITY_MODE=private_ip` plus `SANDBOX_INGRESS=internal` plus VPC-connected API and worker services. Anything that looks like one of those pieces without the others should be treated as a failed rollout, not a partial success.
- Cloud SQL connector/socket mode is still supported for development and staged migration, but it should be described as the transitional path, not the release posture.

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
- The default safe assumption is still a restricted local runner, even though the sandbox service now also supports a credential-gated managed-isolated executor path.
- The sandbox service boundary is launch-safer than worker-local command execution, but the product still needs to surface whether the active executor is local-process or managed-isolated.
- Cloud SQL private IP is now the launch-safer database posture, but only if the deploy scripts confirm the instance private network, VPC connector use, and an internal sandbox ingress setting. If any of those checks fail, the rollout should stop.
- If the worker stays on VPC `all-traffic` egress for an internal sandbox rollout, live provider traffic still needs Cloud NAT or another explicit outbound path before the posture is production-ready.

## Current Launch Evidence

- API coverage has been added for auth, chat, build, usage, step-up, provider-key redaction, workspace suspension, idempotency, notifications, and artifact-scoped access.
- API coverage also now includes workspace admin inspection/update, job inspection/cancel, and richer usage reconciliation outputs with metadata.
- The control plane remains the source of truth for user state, budget limits, and operator actions; execution stays behind the server-side job boundary.
- The branch now supports PostgreSQL DSNs for production control-plane state and Google Cloud Storage-backed artifacts for split API/worker deployment.
- Cloud Run deployment scaffolding now exists for separate API, worker, and sandbox services, with signed handoff between worker and sandbox and posture metadata exposed in health checks.
- Current GCP beta posture has moved toward private Cloud SQL and internal sandbox ingress. The remaining launch risk is rollout drift: if the DB is private but the worker is not on the VPC connector, or if the sandbox is internal but the worker is not routing through the VPC, the deploy must fail rather than silently degrade.
- Provider catalog responses now expose runtime mode, credential source, and readiness reasons so launch-time operator checks can distinguish visible models from live-callable models.
- Provider catalog responses now also expose staged rollout posture so operators can distinguish `rollout_disabled` from missing credentials or mock-only behavior.
- Notification delivery history now distinguishes `receipt_pending` from `delivered`, which is the minimum launch-safe truthfulness bar for backend-driven push status.
- Notification payloads can now carry exact reopen paths, which makes inbox and push navigation more precise without weakening the safety boundary.
- Mobile notification routing now suppresses duplicate reopen attempts from the same tap payload and exposes explicit `revoked` and `mismatch` recovery through the current-device retry path.
- Mobile auth expiry now fails clearly. Terminal auth failure clears the local session, returns the user to sign-in, and keeps the reason visible instead of leaving the app in a fake-authenticated tab shell.
- Workspace switching now clears stale project, run, usage, and provider state before the next workspace loads. That is a launch requirement because the mobile app acts on workspace-scoped truth, not global anonymous data.
- Terminal tabs are now first-class durable session records with replay and idempotent reconnect recovery. That is launch-safer than a local-only terminal illusion, but it still does not justify PTY-equivalence language.
- API and worker health responses now include database connectivity posture so mobile and operator surfaces can tell local/dev, connector, and private-IP modes apart.
- The mobile operator surface now exposes lightweight startup timing marks for the current session. That is launch-support evidence, not user-facing product value, and should stay lightweight until a heavier profiler is clearly justified.
- Project, Usage, and Inbox now carry deliberate loading, empty, retry, and reopen-state treatment on mobile, which reduces the remaining risk of blank or ambiguous operator surfaces under poor connectivity.
- Workspace-wide `typecheck`, `test`, and `build` should be treated as the current minimum verification bar before a beta deployment.
- Compiled Node runtime verification now includes starting the built API service from `apps/api/dist/index.js`.
- Mobile clients continue to present a workspace companion surface instead of a generic cloud computer, which is the launch-safe posture for App Review.
- The IA rename from `Runs` to `Terminal` is launch-safe only because the UI stays explicit about current backend limits. The app must continue to describe the present terminal posture as durable sessionized command execution with constraints, not full interactive shell equivalence.
