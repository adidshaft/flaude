# Device Support

## Status

This document is intentionally conservative. Current evidence comes from:

- Expo-based mobile development on this branch
- in-app startup timing instrumentation
- simulator/emulator-oriented manual QA guidance in `TESTING.md`
- green `pnpm build` output on 2026-04-01 with current exported bundle sizes:
  - web bundle: `1.96 MB`
  - iOS Hermes bundle: `3.66 MB`
  - Android Hermes bundle: `3.66 MB`
  - exported assets: `125`

It is not yet backed by a broad physical-device benchmark matrix. Treat the support guidance below as the current launch recommendation, not a finished certification matrix.

## Minimum Viable Device Class

- iPhone: iPhone 11-class or newer
- Android: Pixel 5 / mid-tier 2021+ device class or newer
- RAM: 4 GB minimum practical floor
- Network: stable 4G/LTE or Wi‑Fi strongly preferred for chat and terminal streaming

Why:

- the app uses multiple data surfaces, bottom sheets, and realtime subscriptions
- terminal/chat recovery depends on reconnecting to durable backend state quickly
- older or low-memory devices are more likely to kill the app during backgrounding
- the current Expo export also ships a relatively heavy asset/font set, so cold start and memory pressure are less forgiving on older devices

## Recommended Device Class

- iPhone: iPhone 13-class or newer
- Android: Pixel 7 / recent flagship-equivalent class
- RAM: 6 GB+
- Network: reliable Wi‑Fi or strong 5G/LTE

Why:

- current work surfaces are still dense enough that extra CPU/GPU headroom improves perceived smoothness
- large thread lists, long terminal output, and repeated context switching benefit from higher memory ceilings

## Known Performance Caveats

- terminal tabs are now durable session records, but still not a true PTY and still need more long-output optimization
- large project/file sets are not fully optimized yet
- More/settings remains one of the heaviest surfaces due to operator depth
- poor-network recovery is functional, but still needs more polish on weak-network devices
- the exported bundles are acceptable for beta, but still large enough that old devices will feel startup and reload cost sooner than recent phones

## Current Support Guidance

- portrait-first phone use is the primary supported posture
- one-handed usage is a design goal; tablet-specific layout work remains deferred
- low-memory app kills should be treated as a real scenario and explicitly tested during manual QA

## Validation Needed Before Wider Release

- real iPhone physical-device pass
- real Android physical-device pass
- poor-network streaming pass for chat and terminal
- low-memory/background-kill recovery pass
- long-list pass for projects, threads, and terminal history
