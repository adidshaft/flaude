import { describe, expect, it } from "vitest";
import {
  buildSupportIssueBrief,
  buildSupportIssueMailtoUrl,
  buildSupportIssueSubject,
  getSupportDeliverySummary,
  getSupportFallbackDetail,
  getSupportPostureDetail,
  getSupportPostureLabel,
  getSupportPostureSummary,
} from "./support-and-feedback";

describe("support and feedback helpers", () => {
  const baseInput = {
    billingChannelLabel: "Web/admin billing",
    currentWorkspaceBillingStatus: "beta",
    currentWorkspaceId: "workspace_1",
    currentWorkspaceName: "Main",
    currentWorkspacePlanId: "beta_byok",
    currentWorkspaceStatus: "active",
    deviceId: "device_123",
    notificationRegistrationStatus: "registered",
    releaseChannelLabel: "Operator-gated beta",
    runtimeModeLabel: "Mock",
    riskEventCount: 1,
    screenLabel: "More",
    unreadCount: 2,
  } as const;

  it("builds a truth-preserving issue brief for invited beta support", () => {
    const brief = buildSupportIssueBrief(baseInput);
    expect(brief).toContain("Flaude beta support brief");
    expect(brief).toContain("Surface: More");
    expect(brief).toContain("Workspace: Main (workspace_1)");
    expect(brief).toContain("Release posture: Operator-gated beta / Web/admin billing");
    expect(brief).toContain("What happened:");
  });

  it("generates a mailto URL that can open an editable support draft", () => {
    const mailtoUrl = buildSupportIssueMailtoUrl(baseInput);
    expect(mailtoUrl).toContain("mailto:?");
    expect(mailtoUrl).toContain("subject=");
    expect(mailtoUrl).toContain("body=");
    expect(buildSupportIssueSubject(baseInput)).toContain("Flaude beta issue: More in Main");
  });

  it("describes support posture truthfully across restricted and suspended states", () => {
    expect(getSupportPostureLabel(baseInput)).toBe("Beta support");
    expect(
      getSupportPostureLabel({
        ...baseInput,
        currentWorkspaceBillingStatus: "restricted",
      }),
    ).toBe("Billing restricted");
    expect(
      getSupportPostureLabel({
        ...baseInput,
        currentWorkspaceStatus: "suspended",
      }),
    ).toBe("Workspace suspended");
    expect(getSupportPostureSummary()).toContain("current launch posture");
    expect(getSupportPostureDetail()).toContain("workspace, plan, billing, runtime, and device");
    expect(getSupportDeliverySummary()).toContain("Share brief is the fallback");
    expect(getSupportFallbackDetail()).toContain("paste the same brief into another tracker");
  });
});
