# Real-Device Validation

Status date: 2026-04-02.

This checklist exists so Flaude does not confuse rendered coverage with real-device evidence. Fill it in for the release-candidate build before any broader invited-beta rollout.

## Local Device Setup

If the release-candidate build is pointing at a local development API, open Sign-in > Connection settings and switch from `localhost` to the detected Wi-Fi API host before testing on a physical phone. The app now preserves that override during dev-session resets so device validation does not fall back to loopback accidentally.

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
- Chat: first live-provider disclosure, acknowledgment restore after sign-out/sign-in, reconnect after backgrounding, and long-thread scrolling
- CLI: session restore, ambiguous command retry, post-spawn input, and tab switching across multiple sessions
- Projects: file draft restore, build trigger, deploy trigger, and preview/download handoff
- More: sign-out, in-app account deletion, support share or mail fallback, and provider-disclosure review state
- Usage: settled versus pending wording, managed-provider posture, and no in-app billing implication

## Evidence To Capture

- one screenshot per primary surface on the release-candidate build
- one short screen recording for Chat reconnect
- one short screen recording for CLI restore and retry recovery
- any failing flow with the visible request id or job id when possible

## Launch Rule

Do not describe Flaude as launch-ready for invited beta unless this matrix has been executed on physical devices for the current release candidate.
