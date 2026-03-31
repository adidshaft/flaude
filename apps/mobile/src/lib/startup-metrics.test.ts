import { describe, expect, it } from "vitest";
import { buildStartupDiagnosticsSnapshot } from "./startup-metrics";

describe("startup metrics", () => {
  it("builds calm startup diagnostics from recorded marks and screen focus", () => {
    expect(
      buildStartupDiagnosticsSnapshot({
        appStartedAt: 1_000,
        marks: {
          root_layout_ready: 1_420,
          tabs_layout_mounted: 1_180,
        },
        screens: {
          home: {
            firstFocusedAt: 1_250,
            focusCount: 2,
            lastFocusedAt: 1_700,
          },
          runs: {
            firstFocusedAt: 1_650,
            focusCount: 1,
            lastFocusedAt: 1_650,
          },
        },
      }),
    ).toEqual({
      firstScreenFocusMs: {
        home: 250,
        runs: 650,
      },
      focusCount: {
        home: 2,
        runs: 1,
      },
      startupReadyMs: 420,
      tabsMountedMs: 180,
    });
  });
});
