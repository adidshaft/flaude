import { describe, expect, it } from "vitest";
import { buildMoreQuickActions } from "./more-quick-actions";

describe("more quick actions", () => {
  it("shows usage and account for every user", () => {
    const actions = buildMoreQuickActions({
      canAccessControlCenter: false,
      riskEventCount: 0,
      settledCostCents: 0,
      unreadCount: 0,
      workspaceStatus: "active",
    });

    expect(actions.map((action) => action.id)).toEqual(["usage", "support", "account"]);
    expect(actions[0]?.detail).toContain("self-serve billing changes");
  });

  it("only shows control center when the user can access operator controls", () => {
    const actions = buildMoreQuickActions({
      canAccessControlCenter: true,
      riskEventCount: 2,
      settledCostCents: 500,
      unreadCount: 1,
      workspaceStatus: "active",
    });

    expect(actions[2]).toMatchObject({ id: "account" });
    expect(actions[3]).toMatchObject({ id: "control_center", tone: "warning" });
  });
});
