# Reliability Model

Status date: 2026-04-02.

## Session Lifecycle

- Tokens persist locally through `SecureStore`.
- App bootstrap no longer treats stored tokens as enough on their own.
- On startup and on foreground return, the app reconciles the current session through `/v1/me`.
- If auth refresh clears the session, the mobile shell returns to sign-in with a precise session notice.
- If the network is temporarily unavailable, startup unblocks after marking the session as degraded rather than trapping the user on a spinner forever.

## Realtime

- Realtime streams still use cursor-based event replay and reconnect backoff.
- Structured websocket error envelopes now matter on the client:
  - auth-invalid and auth-expired errors first try refresh-and-reconnect when the device still has a refresh token
  - only unrecoverable auth failures clear the session
  - non-retryable errors stop reconnect loops instead of blindly retrying forever

## Retry And Idempotency

- The API remains the source of truth for idempotency and replay.
- First-turn chat submit now reuses the same session-create and message-send keys across an ambiguous retry, which prevents duplicate threads under lag or partial failure.
- Terminal session creation, terminal command submission, terminal post-spawn input, build, and deploy now reuse persisted mobile retry intents so ambiguous retries recover the original user action more consistently.

## Input And Focus Lifecycle

- Inputs should never trap the user in a keyboard-first state with no easy way out.
- Tap-outside dismissal, modal dismissal, and back navigation should cooperate instead of competing.
- Terminal input is intentionally narrower than a PTY, so its focus behavior must feel especially clear and escapable.

## Route Recovery And Back Paths

- Route restoration should preserve selected workspace, project, thread, and terminal truth when those ids are still valid.
- If a restored id is stale, the app should fall back to the nearest truthful surface instead of stranding the user.
- Nested project and detail flows should always leave the user with a visible return path.

## Modal And Sheet Contract

- If a sheet or modal is visible, the user should be able to close it through explicit action, platform back behavior, or backdrop dismissal when appropriate.
- Keyboard focus inside a modal should not make the modal feel impossible to escape.

## Action Failure Contract

- If an action is visible, it should either work, be disabled honestly, or fail with a clear next step.
- Recovery should prefer retry, fallback route, or truthful guidance instead of silent no-op behavior.
- Fail-closed behavior is still preferred when the backend cannot safely continue.

## Context Windowing

- Chat no longer relies on a bare omitted-message count when compacting history.
- The send path fetches a slightly wider recent window, keeps only the active prompt budget in full, and summarizes the just-omitted turns deterministically.
- The hot send path no longer performs a separate full-history count query just to describe omitted context.

## Project Recovery

- Build and deploy actions now refresh project, overview, and jobs state together so queued work becomes visible faster after enqueue.
- Project copy stays scoped to real artifact support rather than optimistic runtime claims.

## Deliberate Limits

- No PTY recovery model exists because the product does not promise PTY semantics.
- No offline mutation queue exists yet; recovery remains request/response plus idempotency rather than a full outbox model.
- AI disclosure acknowledgment is server-backed per user, workspace, and provider, but it is still not a broader legal-consent ledger.
