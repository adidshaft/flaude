# End To End Launch Audit

Status: current repo truth pass for the Gemini/UI-overhaul cycle on 2026-04-02.

## Policy sources checked

Checked directly on 2026-04-02:

- Apple App Review Guidelines: [https://developer.apple.com/app-store/review/guidelines/](https://developer.apple.com/app-store/review/guidelines/)
- Google Play User Data policy: [https://support.google.com/googleplay/android-developer/answer/10144311?hl=en](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en)
- Google Play Payments policy: [https://support.google.com/googleplay/android-developer/answer/9858738?hl=en](https://support.google.com/googleplay/android-developer/answer/9858738?hl=en)

## Short Verdict

Flaude is still on the right product path: a mobile-first AI workspace with a compact shell, durable context restoration, thread-level AI controls, constrained CLI truth, and project-root honesty.

The Gemini/UI-overhaul cycle improved the product materially, but the repo is not yet fully launch-clean. The biggest remaining issue is truth drift around auth: the visible mobile sign-in screen is currently password-first/password-only, while the API and client still retain Apple and Google auth hooks and older docs still describe social auth as already live.

## Surface Audit

| Surface | Intended job | What works | What is irrelevant or noisy | What is missing | What is misleading | What should change |
| --- | --- | --- | --- | --- | --- | --- |
| Sign-in | Explain invited-beta access and get a user into the workspace without overstating launch maturity | Compact single-screen flow, invite-only framing, legal links, and a clear password sign-in path | Debug-only connection controls and some auth-method helper text add density | A single repo-level decision on whether provider auth is actually part of launch posture | Docs and helper text still imply Apple/Google auth is live even though the visible UI is password-only | Reconcile docs, tests, config, and UI to one truthful auth posture before claiming launch readiness |
| Home | Summarize workspace state and make the next useful action obvious | Strong current-context, resume actions, and access-state banners | A few cards still carry more state than a first-glance mobile summary needs | Nothing launch-critical | The screen can still feel slightly CLI-forward in mixed states | Keep the current hierarchy, but continue trimming extra context that does not help first-action choice |
| Chat | Provide the main mobile AI collaboration surface with explicit provider/model/project/thread truth | Thread-level provider and model choice, `Planning / Fast`, focused compose, and linked CLI truth | Environment chrome and helper cards can compete with the transcript if overused | Broader cleanup of older wording that still sounds beta-internal | Nothing major on the send path, but the repo should not imply hidden provider capabilities that are not surfaced | Keep the overhaul gains, simplify noisy chrome, and keep disclosure and linked-context truth visible |
| CLI | Expose durable command sessions without pretending to be a full shell | Durable tabs, active/resumable session modeling, and explicit non-PTY framing | Session-management chrome can get visually busy | Stronger overflow handling for dense tab sets | Any shell-equivalence wording would be wrong | Preserve session truth, keep line-input constraints explicit, and avoid “full terminal” language |
| Projects / file directory / project root | Keep project scope, file browsing, preview posture, and build/deploy history anchored to the right project | Clear project-root language, lazy file loading, preview/build/deploy history, and local drafts | Some helper copy repeats the same project-scope idea in multiple places | A lighter way to scan files and recent paths without wading through repeated explanations | Copy must not imply mobile-app build/deploy support or broader deploy-anything capability | Trim repeated helper text and keep build/deploy claims scoped to the actual artifact pipeline |
| Usage | Show settled versus pending usage and billing posture without implying in-app checkout | Settled/pending separation, threshold status, and operator-managed billing posture | Some reconciliation detail reads more internal than most beta users need | Nothing compliance-critical | The app must not read like a place to buy credits or upgrade plans | Keep the no-IAP posture explicit and reduce internal-looking accounting chatter where it adds little user value |
| More | Hold support, account, provider readiness, deletion, and release posture without feeling like raw control-plane plumbing | Support, deletion, legal links, release posture, and provider readiness are all surfaced | The panel is dense and can feel operator-heavy | Cleaner grouping and less repetition around admin-style sections | It can still read like internal plumbing if copy is not kept tight | Simplify the operator-facing sections and keep only truth-bearing actions visible |
| Cross-surface navigation and restoration | Restore the right workspace, project, thread, and terminal context after switching or resuming | Durable restoration exists across the shell, chat, projects, and CLI | Some route-level affordances are more complex than the current user task requires | More deterministic clarity when multiple restore targets compete | The app should not silently swap context or act like the wrong surface is authoritative | Keep restore helpers, but keep the visible current context obvious and deterministic |

## What Stayed Good

- The compact `Home / Chat / CLI / More` shell still fits the product.
- Thread-level model/provider choice is materially better than a global picker.
- `Planning / Fast` is a useful, honest control instead of fake reasoning theater.
- The focused composer is a real mobile improvement.
- Durable CLI sessions and project-root truth make the app feel like an actual workspace.
- Usage and billing posture now read like a constrained beta companion, not a consumer checkout flow.

## What Drifted Or Needs Cleanup

- The sign-in story is split across the UI, API client, backend auth endpoints, and docs.
- Some helper text still sounds like rollout-era scaffolding.
- `More` still carries more operator density than a launch-clean mobile companion should need.
- Several screens repeat the same truth in multiple places, which adds weight without adding clarity.

## Launch Readiness

Is Flaude invited-beta launch-ready right now?

Not yet, at least not as a fully launch-clean repo.

The product shape is right, but the launch story is still drifting in the docs and auth surface. The current build is close enough to feel like a real product, yet not clean enough to ship without either:

1. finishing a consistent social-auth posture, or
2. explicitly narrowing the launch story to password-only mobile sign-in and removing the stale provider-auth assumptions everywhere else.

## Remaining Blockers

- auth posture is not yet one truthful repo-wide story
- rendered mobile verification still needs reconciliation with the current UI
- older launch docs still overstate social auth
- some copy still reads as internal beta scaffolding instead of product guidance
- `More` remains denser than ideal for a launch-clean beta

