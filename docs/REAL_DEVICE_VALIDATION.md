# Real-Device Validation

Status date: 2026-04-02.

This checklist exists so Flaude does not confuse rendered coverage with real-device evidence. Fill it in for the release-candidate build before any broader invited-beta rollout.

## Local Device Setup

If the release-candidate build is pointing at a local development API, open Sign-in > Connection settings and switch from `localhost` to the detected Wi-Fi API host before testing on a physical phone. The app now preserves that override during dev-session resets so device validation does not fall back to loopback accidentally.

## Interaction-Reliability Focus

This cycle is specifically validating:

- tap-outside keyboard dismissal
- terminal keyboard escape and stuck-focus recovery
- modal and sheet open-close predictability
- back navigation from nested project and detail flows
- edit and rename affordance correctness
- retry and fallback clarity after failure

## Record Per Device

Capture these fields for each run:

- device model
- OS version
- build number or commit
- date checked
- tester
- pass/fail summary

## Minimum Matrix

Run at least one current iPhone and one current Android device through:

- Sign-in: email/password auth, legal links, and account-deletion link rendering
- Sign-in: tap outside to dismiss keyboard, switch to the detected Wi-Fi API host if needed, and recover cleanly after a failed auth attempt
- Chat: first live-provider disclosure, acknowledgment restore after sign-out/sign-in, reconnect after backgrounding, and long-thread scrolling
- Chat: keyboard dismissal from compact compose and focused compose, message-reuse/edit affordance behavior, and escape from any open selector or sheet
- CLI: session restore, ambiguous command retry, post-spawn input, and tab switching across multiple sessions
- CLI: terminal keyboard close behavior, tap-outside behavior, rename/archive modal dismissal, and recovery after a failed command or input send
- Projects: file draft restore, build trigger, deploy trigger, and preview/download handoff
- Projects: folder/file row navigation, clear back path from project detail, editor keyboard dismissal, and save/cancel/error recovery
- More: sign-out, in-app account deletion, support share or mail fallback, and provider-disclosure review state
- More: sheet dismissal, numeric-field keyboard dismissal, and failed support/open-mail fallback clarity
- Usage: settled versus pending wording, managed-provider posture, and no in-app billing implication

## Evidence To Capture

- one screenshot per primary surface on the release-candidate build
- one short screen recording for Chat reconnect
- one short screen recording for CLI restore and retry recovery
- any failing flow with the visible request id or job id when possible

## Launch Rule

Do not describe Flaude as launch-ready for invited beta unless this matrix has been executed on physical devices for the current release candidate.

## Findings

Record actual device findings here for the current release candidate:

- iPhone:
- Android:
- Remaining gaps:
