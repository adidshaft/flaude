import { describe, expect, it } from "vitest";
import { buildMoreLaneOptions } from "./more-lanes";

describe("buildMoreLaneOptions", () => {
  it("returns one grouped lane per unique More surface", () => {
    const result = buildMoreLaneOptions({
      alternateWorkspaceCount: 2,
      currentDeviceDeliveryCount: 1,
      currentWorkspaceStatus: "active",
      deviceStatus: "registered",
      executionPostureLabel: "remote service",
      executionPostureTone: "warning",
      providerCallableNowCount: 1,
      providerSavedKeyCount: 2,
      riskEventCount: 0,
      runtimeModeLabel: "Mock",
      unreadCount: 3,
    });

    expect(result.map((lane) => lane.id)).toEqual([
      "activity",
      "workspace",
      "providers",
      "device",
      "security",
    ]);
    expect(result.some((lane) => lane.title === "Projects")).toBe(false);
    expect(result.some((lane) => lane.title === "Usage & billing")).toBe(false);
    expect(result.some((lane) => lane.title === "Workspace & access")).toBe(true);
  });

  it("keeps related activity and security truth together", () => {
    const result = buildMoreLaneOptions({
      alternateWorkspaceCount: 0,
      currentDeviceDeliveryCount: 0,
      currentWorkspaceStatus: "suspended",
      deviceStatus: "failed",
      executionPostureLabel: "local fallback",
      executionPostureTone: "warning",
      providerCallableNowCount: 0,
      providerSavedKeyCount: 0,
      riskEventCount: 2,
      runtimeModeLabel: "Live",
      unreadCount: 0,
    });

    expect(result[0]).toMatchObject({
      accessoryLabel: "clear",
      title: "Activity",
    });
    expect(result[0]?.detail).toContain("Unread alerts, finished work, and older receipts");
    expect(result[4]).toMatchObject({
      accessoryLabel: "2 review",
      accessoryTone: "warning",
      title: "Security & execution",
    });
    expect(result[4]?.detail).toContain("runtime boundary truth");
  });

  it("keeps provider readiness with provider controls instead of the security lane", () => {
    const result = buildMoreLaneOptions({
      alternateWorkspaceCount: 0,
      currentDeviceDeliveryCount: 0,
      currentWorkspaceStatus: "active",
      deviceStatus: "registered",
      executionPostureLabel: "managed executor",
      executionPostureTone: "success",
      providerCallableNowCount: 2,
      providerSavedKeyCount: 1,
      riskEventCount: 0,
      runtimeModeLabel: "Live",
      unreadCount: 1,
    });

    expect(result[2]).toMatchObject({
      accessoryLabel: "2 live",
      title: "Providers & models",
    });
    expect(result[2]?.detail).toContain("Model readiness");
  });
});
