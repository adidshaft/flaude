# Store Compliance Audit

Status: phase 115 baseline audit for the current branch on 2026-04-02.

This audit treats Flaude as it actually exists today:

- mobile-first AI workspace
- invited and operator-gated beta
- BYOK-first by default
- constrained non-PTY cloud workbench, not a general remote desktop
- web or operator-managed billing, not in-app consumer purchase

## Official policy sources checked on 2026-04-02

Apple:

- App Review Guidelines, last updated February 6, 2026: https://developer.apple.com/app-store/review/guidelines/

Google:

- User Data policy: https://support.google.com/googleplay/android-developer/answer/10144311?hl=en
- Payments policy: https://support.google.com/googleplay/android-developer/answer/9858738?hl=en
- Offering an alternative billing system for users in the United States: https://support.google.com/googleplay/android-developer/answer/16497028?hl=en

## Verified policy conclusions

### Apple

- Guideline 4.8 requires an Apple-equivalent primary login option if the app offers Google Sign-In or another third-party/social login for the primary app account.
- Guideline 4.8 exceptions do not cleanly fit Flaude's current auth posture because the app is not exclusively using a company-owned login system, is not only a client for one external third-party account, and currently supports direct in-app account creation.
- Guideline 5.1.1 requires an in-app privacy-policy link, data-retention and deletion explanation, and in-app account deletion when the app supports account creation.
- Guideline 5.1.2 requires clear disclosure and explicit permission before sharing personal data with third parties, including third-party AI.
- Guideline 3.1.1 still applies to digital features sold in-app.
- Guideline 3.1.3(c) and 3.1.3(f) still support the narrower companion or enterprise-service posture with no in-app purchase flow and no purchase CTA.

### Google Play

- The User Data policy requires transparent disclosure of access, collection, use, handling, and sharing of user data.
- If data access, collection, use, or sharing is not within the user's reasonable expectation, Google requires an in-app prominent disclosure and affirmative consent before collection starts.
- The User Data policy also requires in-app account deletion if the app allows in-app account creation, plus an outside-the-app deletion route.
- The Payments policy still requires Google Play Billing for digital goods or services sold in-app unless a specific exception or enrolled billing program applies.
- The US alternative billing program exists, but Google states developers relying on that path must enroll and comply with the program requirements; the current published deadline cited for legacy US alternative billing outside the pilot path is January 28, 2026.

## Launch-path decision

Flaude should remain on the invited beta companion path for this cycle:

- no in-app purchase flow
- no self-serve credit packs
- no self-serve subscription or upgrade CTA
- usage visibility stays in-app
- billing and entitlement changes stay on web or operator-admin surfaces

This is the narrower and more defensible path against both Apple and Google policy for the current product truth.

## Surface audit

### Sign-in

Intended job:

- explain invited-beta workspace posture quickly
- let a user authenticate without implying public-launch or consumer SaaS posture
- carry the user cleanly into workspace activation

Current state:

- email/password sign-in and registration are functional in [apps/mobile/app/sign-in.tsx](/Users/amanpandey/projects/flaude/apps/mobile/app/sign-in.tsx)
- activation tracking and workspace bootstrap are already wired

Keep:

- compact single-screen auth flow
- calm invite-only beta framing
- workspace-first activation after sign-in

Irrelevant or noisy:

- the line `Secure, terminal-first client.` in [apps/mobile/app/sign-in.tsx](/Users/amanpandey/projects/flaude/apps/mobile/app/sign-in.tsx) overstates the product and tilts toward remote-shell framing
- the current screen has no visible legal links and no account-deletion posture

Missing:

- Sign in with Apple
- Google Sign-In
- privacy-policy and terms links on the auth surface
- explicit account-deletion path or account-deletion disclosure

Misleading:

- the auth copy currently emphasizes terminal identity instead of mobile workspace identity
- adding Google Sign-In without Apple Sign-In would be App Store risky

### Home

Intended job:

- summarize workspace state and make the fastest useful next action obvious

Current state:

- [apps/mobile/app/(tabs)/index.tsx](/Users/amanpandey/projects/flaude/apps/mobile/app/(tabs)/index.tsx) is strong on context, resume actions, and access-state banners

Keep:

- workspace context card
- primary action priority
- honest blocked or restricted banners

Irrelevant or noisy:

- low-signal detail density in some sections still reads like internal state reporting rather than first-value guidance

Missing:

- nothing launch-critical beyond a fresh copy pass after auth and billing posture changes land

Misleading:

- low risk here; this surface is mostly on-model already

### Chat

Intended job:

- give users a mobile-first AI collaboration surface with explicit provider, model, project, and thread truth

Current state:

- [apps/mobile/app/(tabs)/chat.tsx](/Users/amanpandey/projects/flaude/apps/mobile/app/(tabs)/chat.tsx) keeps thread-level provider, model, mode, project, and linked CLI truth
- compact and focused composer patterns are valuable

Keep:

- thread-level model choice
- `Planning / Fast`
- project-aware context
- linked CLI/session truth

Irrelevant or noisy:

- some recent composer chrome in [apps/mobile/src/components/chat/compose.tsx](/Users/amanpandey/projects/flaude/apps/mobile/src/components/chat/compose.tsx) dropped supporting truth labels that older tests were still expecting

Missing:

- explicit first-use AI provider disclosure before the first provider-backed request
- a later, non-blocking place to review the user's provider-sharing consent posture

Misleading:

- the app currently exposes provider/billing truth, but it does not yet explicitly stop the first provider-backed send to explain third-party sharing

### CLI

Intended job:

- expose durable cloud-side command sessions without implying PTY or unrestricted shell capability

Current state:

- [apps/mobile/app/(tabs)/runs.tsx](/Users/amanpandey/projects/flaude/apps/mobile/app/(tabs)/runs.tsx) is still correctly positioned as session-based work, not a raw terminal app
- restore logic and active-session truth remain strong

Keep:

- durable tabs
- active versus resumable session modeling
- explicit runtime posture labels

Irrelevant or noisy:

- some presentation churn has drifted rendered test expectations without clearly improving the underlying product truth

Missing:

- nothing store-critical beyond keeping remote-shell overclaim out of UI copy

Misleading:

- no major new store issue found, but this surface must continue to avoid full-shell framing

### Projects

Intended job:

- keep project root, preview posture, and next project action legible on a phone

Current state:

- [apps/mobile/app/(tabs)/projects.tsx](/Users/amanpandey/projects/flaude/apps/mobile/app/(tabs)/projects.tsx) is useful and mostly truthful
- project scope card and work-context links are worth keeping

Keep:

- project scope card
- project search
- explicit preview/build state

Irrelevant or noisy:

- some explanatory copy is longer than it needs to be for repeated daily use

Missing:

- no major auth/compliance blocker here

Misleading:

- watch older copy that can still imply broader build or deploy coverage than currently supported

### Usage

Intended job:

- show settled versus pending usage and billing posture without implying in-app purchase

Current state:

- [apps/mobile/app/(tabs)/usage.tsx](/Users/amanpandey/projects/flaude/apps/mobile/app/(tabs)/usage.tsx) is already strong on settled-versus-estimated truth and workspace context

Keep:

- settled versus pending split
- budget and token posture
- operator-managed billing language

Irrelevant or noisy:

- some reconciliation detail is more internal than beta users need on first scan

Missing:

- a cleaner explicit statement that upgrades or managed changes do not happen in-app for this launch posture

Misleading:

- low current risk, but the screen must continue to avoid any buy-more or upgrade affordance

### More

Intended job:

- hold account, support, provider readiness, device posture, and operator-gated controls without looking like raw control-plane plumbing

Current state:

- [apps/mobile/app/(tabs)/more.tsx](/Users/amanpandey/projects/flaude/apps/mobile/app/(tabs)/more.tsx) is still the densest and riskiest surface
- it contains both genuinely valuable product truth and too much operator/admin detail for regular invited users

Keep:

- release posture summary
- provider readiness visibility
- support/report flow
- role-gated operator/admin controls

Irrelevant or noisy:

- the surface still reads too much like an internal control center in places
- workspace billing controls are technically truthful but visually heavy for non-operator members

Missing:

- privacy policy and terms access from an account/auth-adjacent location
- account deletion entry point
- visible provider disclosure status after first consent

Misleading:

- the sheer amount of control-plane detail can make Flaude feel more like internal tooling than a product-grade invited beta

## UI-overhaul assessment

Worth keeping:

- compact mobile shell and stronger hierarchy on Home, Projects, and Usage
- thread-level provider and mode controls in Chat
- focused compose path for narrow screens
- work-context cards that keep workspace and project truth visible

Should be simplified or narrowed:

- auth hero copy that drifts toward terminal identity
- extra chrome in the compact composer that removed explanatory truth without replacing it
- More-screen operator density for non-operators
- any styling shift that makes the product look like a remote shell or broader cloud computer

## Current invited-beta readiness verdict

Still on the right product path:

- yes, if Flaude stays an invited beta companion and tightens auth, legal, disclosure, and account-deletion posture

Launch-ready for invited beta today:

- not yet

Main blockers:

- social sign-in not implemented
- Apple-equivalent login not present if Google is added
- no visible privacy-policy and terms links on auth
- no account-deletion path despite in-app account creation
- no explicit first-use provider-sharing disclosure before live AI requests
- More remains too operator-dense for a clean beta launch surface

Launch-ready for consumer store posture:

- no

Reasons:

- billing posture is intentionally not consumer self-serve
- in-app purchase is not implemented and should remain out of scope for this cycle
- CLI, build, and deploy posture remain intentionally narrower than a public consumer cloud-workstation claim

## Required doc updates from this audit

- Add this audit as the source of truth for launch-compliance findings.
- Update [docs/LAUNCH_CLEANUP_PLAN.md](/Users/amanpandey/projects/flaude/docs/LAUNCH_CLEANUP_PLAN.md) to sequence:
  1. docs and policy lock
  2. test baseline repair
  3. social auth plus Apple parity
  4. legal links and account deletion
  5. AI disclosure gate
  6. billing posture narrowing
  7. More-screen cleanup
- Update [docs/AUTH_MODEL.md](/Users/amanpandey/projects/flaude/docs/AUTH_MODEL.md) to include Apple, Google, email/password, and account deletion.
- Update [docs/AI_DISCLOSURE_MODEL.md](/Users/amanpandey/projects/flaude/docs/AI_DISCLOSURE_MODEL.md) to document why a first-use disclosure is required for this product posture.
- Update [docs/BILLING_POSTURE_MODEL.md](/Users/amanpandey/projects/flaude/docs/BILLING_POSTURE_MODEL.md) to keep the invited-beta companion path explicit.
