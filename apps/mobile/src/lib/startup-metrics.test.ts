import { describe, expect, it } from "vitest";
import { assessStartupTiming, buildStartupDiagnosticsSnapshot } from "./startup-metrics";

describe("startup metrics", () => {
  it("builds calm startup diagnostics from recorded marks and screen focus", () => {
    expect(
      buildStartupDiagnosticsSnapshot({
        appStartedAt: 1_000,
        marks: {
          fonts_loaded: 1_310,
          root_layout_ready: 1_420,
          session_bootstrap_complete: 1_190,
          tabs_layout_mounted: 1_180,
        },
        screens: {
          home: {
            firstFocusedAt: 1_250,
            focusCount: 2,
            lastFocusedAt: 1_700,
          },
          terminal: {
            firstFocusedAt: 1_650,
            focusCount: 1,
            lastFocusedAt: 1_650,
          },
        },
      }),
    ).toEqual({
      firstScreenFocusMs: {
        home: 250,
        terminal: 650,
      },
      focusCount: {
        home: 2,
        terminal: 1,
      },
      fontsLoadedMs: 310,
      sessionBootstrapMs: 190,
      startupReadyMs: 420,
      tabsMountedMs: 180,
    });
  });

  it("calibrates startup timings into named operator-friendly bands", () => {
    expect(assessStartupTiming("startup_ready", 980)).toEqual({
      label: "calm",
      summary: "Hydrated state plus fonts should stay near a one-second launch on a healthy device.",
      tone: "success",
    });

    expect(assessStartupTiming("tabs_mounted", 640)).toEqual({
      label: "slow",
      summary: "Router shell is landing later than the target budget and deserves another pass.",
      tone: "warning",
    });

    expect(assessStartupTiming("runs_focus", null)).toEqual({
      label: "pending",
      summary: "Runs focus has not been measured yet on this session.",
      tone: "neutral",
    });
  });
});
