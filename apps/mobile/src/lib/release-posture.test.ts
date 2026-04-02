import { describe, expect, it } from "vitest";
import {
  getBillingChannelLabel,
  getReleaseChannelLabel,
  getReleasePostureConstraints,
  getReleasePostureSummary,
} from "./release-posture";

describe("release posture helpers", () => {
  it("keeps the mobile billing and launch posture explicit", () => {
    expect(getReleaseChannelLabel()).toBe("Operator-gated beta");
    expect(getBillingChannelLabel()).toBe("Web/admin billing");
    expect(getReleasePostureSummary()).toContain("workspace companion");
    expect(getReleasePostureSummary()).toContain("not in-app");
    expect(getReleasePostureConstraints()).toContain("No in-app credit packs");
    expect(getReleasePostureConstraints()).toContain("no remote-desktop framing");
  });
});
