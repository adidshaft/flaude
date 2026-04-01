# Device Support

## Status

This document is intentionally conservative. Current evidence comes from:

- Expo-based mobile development on this branch
- `apps/mobile/src/lib/startup-metrics.ts` timing budgets and diagnostics
- large-list, reconnect, and startup unit coverage in the mobile test suite
- simulator/emulator-oriented manual QA guidance in `TESTING.md`
- green `pnpm build` output on 2026-04-01 with current exported bundle sizes:
  - web bundle: `1.97 MB`
  - iOS Hermes bundle: `3.67 MB`
  - Android Hermes bundle: `3.67 MB`

It is not yet backed by a broad physical-device benchmark matrix, especially across low-end hardware and weak-network runs. Treat the support guidance below as the current launch recommendation, not a finished certification matrix.

## Toolchain Baseline

- App toolchain: Expo SDK 54, React Native 0.81, React 19
- Conservative OS floor for packaged builds: iOS 15.1+ and Android 7+ (`SDK 24`) based on the current Expo 54 support window
- Product rollout baseline should still target much newer hardware than the absolute toolchain floor

## Minimum Viable Device Class

- iPhone: iPhone 11-class or newer
- Android: Pixel 5 / mid-tier 2021+ device class or newer
- RAM: 4 GB minimum practical floor
- Network: stable 4G/LTE or Wi-Fi strongly preferred for chat and terminal streaming

Why:

- the app uses multiple data surfaces, bottom sheets, and realtime subscriptions
- terminal/chat recovery depends on reconnecting to durable backend state quickly
- older or low-memory devices are more likely to kill the app during backgrounding
- the current Expo export ships a non-trivial bundle and asset set, so cold start and memory pressure are less forgiving on older devices

## Recommended Device Class

- iPhone: iPhone 13-class or newer
- Android: Pixel 7 / recent flagship-equivalent class
- RAM: 6 GB+
- Network: reliable Wi-Fi or strong 5G/LTE

Why:

- large thread lists, long terminal output, and repeated context switching benefit from higher memory ceilings
- current work surfaces are still dense enough that extra CPU/GPU headroom improves perceived smoothness
- reconnect and background recovery feel materially calmer with more memory headroom

## Degraded But Supported Class

This is the most conservative class we should describe as degraded-but-supported today, and it still needs manual validation before broader rollout:

- iPhone: iPhone XR / iPhone SE (2nd gen)-class
- Android: 2020-era mid-tier Android devices with 4 GB RAM
- Network: usable on weaker LTE, but expect slower chat/terminal recovery and more visible loading states

Expected degradation:

- slower cold start and tab-switch recovery
- more aggressive background eviction during long chats or terminal sessions
- reduced comfort on large project lists, long terminal scrollback, and repeated workspace switching

## Startup Budget Evidence

The in-app startup instrumentation currently uses these budget bands:

- router shell mount: calm under `350 ms`, slow over `900 ms`
- session bootstrap: calm under `450 ms`, slow over `1,000 ms`
- startup ready: calm under `1,200 ms`, slow over `2,200 ms`
- first home focus: calm under `900 ms`, slow over `1,600 ms`
- first terminal focus: calm under `1,300 ms`, slow over `2,200 ms`

These are not certification numbers. They are the current evidence-backed budgets the app uses to flag hot startup behavior during manual QA.

## Known Performance Caveats

- terminal tabs are durable session records, but still not a true PTY and still need more long-output optimization
- large project/file sets are not fully optimized yet
- More/settings remains one of the heaviest surfaces due to operator depth
- poor-network recovery is functional, but still needs more polish on weak-network devices
- the exported bundles are acceptable for beta, but still large enough that older devices will feel startup and reload cost sooner than recent phones

## Current Support Guidance

- portrait-first phone use is the primary supported posture
- one-handed usage is a design goal; tablet-specific layout work remains deferred
- low-memory app kills should be treated as a real scenario and explicitly tested during manual QA
- weak-network behavior is supported only when the user can tolerate reconnect-safe, stateful recovery rather than uninterrupted realtime feel

## Validation Needed Before Wider Release

- real iPhone physical-device pass
- real Android physical-device pass
- poor-network streaming pass for chat and terminal
- low-memory/background-kill recovery pass
- long-list pass for projects, threads, and terminal history
