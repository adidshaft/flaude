import { describe, expect, it } from "vitest";
import { getEmptySurfacePrompt, getWorkspaceAccessBanner } from "./access-states";

describe("access state helpers", () => {
  it("describes invited beta and restricted workspace posture clearly", () => {
    expect(
      getWorkspaceAccessBanner({
        planId: "beta_byok",
        status: "active",
      }),
    ).toMatchObject({
      actionLabel: "Review access",
      title: "Invited beta access",
      tone: "primary",
    });
    expect(
      getWorkspaceAccessBanner({
        planId: "beta_byok",
        status: "active",
      })?.detail,
    ).toContain("provider key");
    expect(
      getWorkspaceAccessBanner({
        planId: "beta_byok",
        status: "active",
      })?.detail,
    ).toContain("operator and admin surfaces");

    expect(
      getWorkspaceAccessBanner({
        billingStatus: "restricted",
        planId: "pilot_managed",
        status: "active",
      }),
    ).toMatchObject({
      actionLabel: "Open More",
      title: "Billing restricted",
      tone: "danger",
    });
    expect(
      getWorkspaceAccessBanner({
        billingStatus: "restricted",
        planId: "pilot_managed",
        status: "active",
      })?.detail,
    ).toContain("managed work is paused");

    expect(
      getWorkspaceAccessBanner({
        planId: "team_managed",
        status: "active",
      })?.detail,
    ).toContain("operator and admin surfaces");

    expect(
      getWorkspaceAccessBanner({
        planId: "team_managed",
        status: "suspended",
      }),
    ).toMatchObject({
      actionLabel: "Open More",
      title: "Workspace suspended",
      tone: "danger",
    });
    expect(
      getWorkspaceAccessBanner({
        planId: "team_managed",
        status: "suspended",
      })?.detail,
    ).toContain("app stays read-only");
  });

  it("keeps empty-state prompts compact and action-oriented", () => {
    expect(getEmptySurfacePrompt("home")).toMatchObject({
      actionLabel: "Start chat",
      secondaryActionLabel: "Open More",
      title: "No recent work yet",
    });

    expect(getEmptySurfacePrompt("projects")).toMatchObject({
      actionLabel: "Open chat",
      secondaryActionLabel: "Review access",
      title: "No projects yet",
    });

    expect(getEmptySurfacePrompt("usage")).toMatchObject({
      actionLabel: "Open chat",
      secondaryActionLabel: "Open CLI",
      title: "No usage entries yet",
    });

    expect(getEmptySurfacePrompt("chat")).toMatchObject({
      actionLabel: "Send first prompt",
      secondaryActionLabel: "Choose thread",
      title: "Start a chat",
    });
  });
});
