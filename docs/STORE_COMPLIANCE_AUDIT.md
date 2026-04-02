# Store Compliance Audit

Status: updated for the integrated launch-readiness branch on 2026-04-02.

This audit treats Flaude as it exists after the current auth, billing-truth, deletion, and AI-disclosure work:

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

- Guideline 4.8 matters if the app uses third-party login for the primary account, but the current mobile launch posture is email/password only, so the launch does not depend on that exception path.
- Guideline 5.1.1 requires a visible privacy-policy path and in-app account deletion when the app supports account creation.
- Guideline 5.1.2 requires clear disclosure before sharing user data with third parties when that sharing is material to the experience.
- Guideline 3.1.1 still applies to digital features sold in-app.
- Guideline 3.1.3(c) and 3.1.3(f) support the narrower companion posture with no in-app purchase flow and no purchase CTA.

### Google Play

- The User Data policy requires transparent disclosure of collection, use, and sharing of user data.
- When sharing is not within reasonable user expectation, Google requires an in-app prominent disclosure and affirmative consent before collection starts.
- If the app allows in-app account creation, Google also requires in-app account deletion plus an outside-the-app deletion route.
- The Payments policy still requires Google Play Billing for in-app digital-goods sales unless a specific exception or enrolled billing program applies.
- The US alternative billing program exists, but it is heavier than Flaude's current invited-beta posture and does not justify a quiet external checkout path.

## Launch-path decision

Flaude should remain on the invited-beta companion path for this cycle:

- no in-app purchase flow
- no self-serve credit packs
- no self-serve subscription or upgrade CTA
- usage visibility stays in-app
- billing and entitlement changes stay on web or operator-admin surfaces
- mobile sign-in stays email/password only

This remains the narrowest defensible policy posture for the current product truth.

## Surface audit

### Sign-in

Intended job:

- explain invited-beta workspace posture quickly
- let a user authenticate without implying public-launch or consumer SaaS posture
- carry the user cleanly into workspace activation

Current state:

- [apps/mobile/app/sign-in.tsx](/Users/amanpandey/projects/flaude/apps/mobile/app/sign-in.tsx) now offers a compact email/password auth card
- visible Privacy Policy, Terms of Service, and Account Deletion links are present on the auth surface
- provider auth still exists in the backend, but it is no longer part of the mobile launch surface

Keep:

- compact single-screen auth flow
- workspace-first copy
- invited-beta framing

Irrelevant or noisy:

- provider-login fallback messaging is no longer needed on the mobile launch surface

Missing:

- no major UI gap remains here

Misleading:

- residual risk is operational, not structural: the configured external privacy and deletion URLs still need to be published in production

### Home

Intended job:

- summarize workspace state and make the fastest useful next action obvious

Current state:

- [apps/mobile/app/(tabs)/index.tsx](/Users/amanpandey/projects/flaude/apps/mobile/app/(tabs)/index.tsx) is strong on context, resume actions, and access-state banners

Keep:

- workspace context card
- primary action hierarchy
- honest blocked or restricted banners

Irrelevant or noisy:

- some cards still carry more state detail than a first-glance mobile summary strictly needs

Missing:

- no launch-critical gap

Misleading:

- the current return-to-work ordering can still favor CLI over chat in some mixed-workspace states, which slightly pulls the product back toward terminal-first framing

### Chat

Intended job:

- give users a mobile-first AI collaboration surface with explicit provider, model, project, and thread truth

Current state:

- [apps/mobile/app/(tabs)/chat.tsx](/Users/amanpandey/projects/flaude/apps/mobile/app/(tabs)/chat.tsx) keeps thread-level provider, model, mode, project, and linked CLI truth
- the first live provider-backed send is now blocked behind explicit disclosure
- disclosure acknowledgment is persisted per workspace and provider in [apps/mobile/src/lib/ai-disclosure.ts](/Users/amanpandey/projects/flaude/apps/mobile/src/lib/ai-disclosure.ts)

Keep:

- thread-level model choice
- `Planning / Fast`
- project-aware context
- linked CLI truth
- first-send provider disclosure

Irrelevant or noisy:

- the newer environment-context chrome is helpful, but it should stay secondary to the transcript and composer

Missing:

- no launch-critical blocker remains on the send path

Misleading:

- disclosure persistence is now server-backed, but docs and operators should still avoid describing it as a broader legal-consent ledger

### CLI

Intended job:

- expose durable cloud-side command sessions without implying PTY or unrestricted shell capability

Current state:

- [apps/mobile/app/(tabs)/runs.tsx](/Users/amanpandey/projects/flaude/apps/mobile/app/(tabs)/runs.tsx) remains correctly positioned as session-based work, not a raw terminal app

Keep:

- durable tabs
- active versus resumable session modeling
- explicit runtime posture labels

Irrelevant or noisy:

- minor layout churn was enough to cause rendered-test drift, but not enough to justify changing the product claim

Missing:

- no store-critical gap here

Misleading:

- this surface must continue to avoid full-shell framing

### Projects

Intended job:

- keep project root, preview posture, and next project action legible on a phone

Current state:

- [apps/mobile/app/(tabs)/projects.tsx](/Users/amanpandey/projects/flaude/apps/mobile/app/(tabs)/projects.tsx) is useful and mostly truthful

Keep:

- project scope card
- project search
- explicit preview and build state

Irrelevant or noisy:

- some repeated helper copy could still be trimmed

Missing:

- no major auth or compliance blocker

Misleading:

- older copy still needs to avoid implying broader build or deploy coverage than the repo actually supports

### Usage

Intended job:

- show settled versus pending usage and billing posture without implying in-app purchase

Current state:

- [apps/mobile/app/(tabs)/usage.tsx](/Users/amanpandey/projects/flaude/apps/mobile/app/(tabs)/usage.tsx) is strong on settled-versus-estimated truth and operator-managed billing posture

Keep:

- settled versus pending split
- budget and token posture
- operator-managed billing language

Irrelevant or noisy:

- some reconciliation detail is still more internal than many beta users will need

Missing:

- no major compliance gap remains here

Misleading:

- low current risk, provided the app continues to avoid buy-more or upgrade affordances

### More

Intended job:

- hold account, support, provider readiness, device posture, and role-gated operator controls without reading like raw control-plane plumbing

Current state:

- [apps/mobile/app/(tabs)/more.tsx](/Users/amanpandey/projects/flaude/apps/mobile/app/(tabs)/more.tsx) now includes account legal links, AI disclosure review state, and in-app account deletion
- release posture, support/report flow, and provider readiness remain valuable
- this is still the densest surface in the app

Keep:

- release posture summary
- provider readiness visibility
- support/report flow
- role-gated operator-admin controls
- account legal and deletion access

Irrelevant or noisy:

- the workspace and admin sections are still denser than they should be for a normal invited member

Missing:

- no launch-critical compliance gap remains on this surface

Misleading:

- the main risk is readability, not policy: operator/admin controls still feel heavier than the rest of the product

## Product-path judgment

### Are we still on the right product path?

Yes.

The product still reads as a mobile-first AI workspace with constrained cloud execution, not a generic remote desktop. The strongest recent UI-overhaul changes are the compact auth card, Home work-context hierarchy, focused compose, project scope cards, and usage truth. The noisiest remaining area is still `More`.

### Is the current product launch-ready?

Yes for the intended invited-beta companion posture, with explicit external follow-through still required before store submission.

The code path is now materially closer to a truthful launch candidate:

- mobile sign-in is email/password only
- Privacy Policy, Terms, and Account Deletion links are present
- in-app account deletion exists
- first-use provider disclosure exists
- billing posture stays operator-managed and no-IAP
- tests and rendered verification are aligned with the current UI

It is still not ready to describe as consumer-store ready or public self-serve because:

- the external legal pages still need final production publication at the configured URLs
- real-phone validation still needs to be executed against the manual matrix in `docs/REAL_DEVICE_VALIDATION.md`
- `More` still carries too much control-center density for a calm consumer-facing surface

## Remaining blockers and follow-through

- publish the Privacy Policy and Account Deletion pages at the configured external URLs
- keep the billing posture on the operator-managed companion path unless a full in-app purchase program is deliberately added later
- keep the current disclosure model documented as a server-backed acknowledgment record rather than a broader consent ledger
- continue trimming `More` density before any broader rollout

Missing:

- published privacy and terms pages at their external URLs
- the configured outside-the-app deletion route still needs production publication
- more real-phone validation on dense workspace flows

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

- yes in repo shape and verification posture, provided the remaining published-legal and operational follow-through is completed before submission

Main blockers:

- mobile sign-in must stay email/password only and not drift back toward social-login wording
- published privacy-policy and terms pages still need to be deployed at their external URLs
- the outside-the-app deletion route now exists in repo-owned config and docs, but still needs production publication
- AI disclosure is server-backed now, but it still should not be described as a broader legal-consent record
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
  3. mobile auth narrowing and legal links
  4. account deletion and published policy wording
  5. AI disclosure gate
  6. billing posture narrowing
  7. More-screen cleanup
- Update [docs/AUTH_MODEL.md](/Users/amanpandey/projects/flaude/docs/AUTH_MODEL.md) to reflect the email/password-only mobile launch posture.
- Update [docs/AI_DISCLOSURE_MODEL.md](/Users/amanpandey/projects/flaude/docs/AI_DISCLOSURE_MODEL.md) to document why a first-use disclosure is required for this product posture.
- Update [docs/BILLING_POSTURE_MODEL.md](/Users/amanpandey/projects/flaude/docs/BILLING_POSTURE_MODEL.md) to keep the invited-beta companion path explicit.
