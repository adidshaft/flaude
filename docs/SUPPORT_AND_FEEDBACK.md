# Support And Feedback

Flaude is still an invited beta, so support should stay lightweight, truthful, and easy to reach from the app without pretending there is a consumer help desk or live in-app ticketing system.

## User-Facing Path

- Open `More`
- Choose `Support`
- Use `Report issue` to open a prefilled mail draft when the device can handle `mailto:` links
- Use `Share brief` if you want to route the same support note through another app or workflow

If a device cannot open the mail draft directly, the user should see a graceful failure message and can fall back to `Share brief` or paste the same brief into another tracker. The same surface should keep retry and share actions visible so the fallback does not feel hidden.

The user-facing fallback should stay explicit that mail-draft opening is device-dependent, not guaranteed.

The support note is intentionally compact and beta-appropriate. It includes:

- current screen
- current route
- workspace id and workspace name
- plan and billing status
- workspace status
- release and billing access summary
- runtime mode
- notification registration state
- unread alert count
- risk-event count
- device id

## What The Report Is For

Use the support space for:

- bugs
- confusing empty states
- access or gating confusion
- billing-posture misunderstandings
- blocked launch-path questions
- beta feedback that should reach an operator quickly

Do not use it to request unsupported product changes that would contradict the current launch posture, such as:

- in-app checkout
- consumer subscription changes inside the mobile app
- unrestricted shell access
- broad deploy-anything claims

## Operator Triage

When a support report lands, the operator should:

1. Confirm the workspace and current beta lane.
2. Reproduce the reported state on the same screen or route.
3. Check whether the issue is a product bug, a launch-posture mismatch, or a support expectation gap.
4. Inspect usage, runtime, and risk context before asking the user for more detail.
5. Reply with the next allowed action instead of a vague acknowledgement.

See also: [Operator Beta Playbook](./OPERATOR_BETA_PLAYBOOK.md)

## Support Truth

- Support must not imply that the product is publicly launched.
- Support must not promise billing changes from the mobile app.
- Support must not ask the user to expose secrets, provider keys, or token values.
- Support should keep the product feeling calm, deliberate, and beta-safe.
