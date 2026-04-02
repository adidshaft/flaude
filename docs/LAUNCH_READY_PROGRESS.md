# Launch Ready Progress

## Baseline

Current status: the repo now presents a launch-shaped invited-beta product with the major auth-truth split resolved in favor of a narrower email/password-only mobile posture.

## What Is Already Launch-Shaped

- compact `Home / Chat / CLI / More` shell
- durable workspace, project, thread, and CLI restoration
- thread-level provider/model selection
- `Planning / Fast` mode control
- focused mobile composer
- honest CLI constraints and project-root truth
- usage and billing posture that stays outside consumer checkout
- support, deletion, legal access, and account posture on the `More` surface

## What Still Needs Cleanup

- published legal pages still need to be deployed at the configured external URLs
- the outside-the-app deletion route now exists in repo-owned config and docs, but still needs production publication
- AI disclosure persistence is now server-backed per user, workspace, and provider, but it still is not a broader legal-consent ledger
- `More` is still denser than the rest of the app and should keep being trimmed before any broader rollout
- real-phone validation still needs to be executed against the explicit manual matrix in `docs/TESTING.md`

## Assessment

The product direction is still right. The repo now reads like a truthful invited-beta companion: email/password-only mobile auth, no in-app billing path, explicit CLI constraints, and launch docs that match the current UI. The remaining work is operational follow-through, not another repo-wide redesign.
