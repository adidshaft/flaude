import { describe, expect, it } from "vitest";
import {
  getActivationCopy,
  getByokPrimer,
  getOnboardingPrimer,
  pickPreferredWorkspaceId,
} from "./onboarding";

describe("onboarding helpers", () => {
  it("prefers the current workspace, then the first active workspace, then the first available workspace", () => {
    expect(
      pickPreferredWorkspaceId(
        [
          { id: "workspace_1", name: "Primary", status: "active" },
          { id: "workspace_2", name: "Pilot", status: "suspended" },
        ],
        "workspace_2",
      ),
    ).toBe("workspace_2");

    expect(
      pickPreferredWorkspaceId(
        [
          { id: "workspace_1", name: "Primary", status: "suspended" },
          { id: "workspace_2", name: "Pilot", status: "active" },
        ],
        null,
      ),
    ).toBe("workspace_2");

    expect(
      pickPreferredWorkspaceId(
        [
          { id: "workspace_1", name: "Primary", status: "suspended" },
          { id: "workspace_2", name: "Pilot", status: "suspended" },
        ],
        null,
      ),
    ).toBe("workspace_1");
  });

  it("describes the invite-only beta, BYOK-first, and first-value path", () => {
    const primer = getOnboardingPrimer();
    expect(primer.map((item) => item.title)).toEqual([
      "Invite-only beta",
      "BYOK-first access",
      "First-value path",
    ]);
    expect(getByokPrimer().detail).toContain("workspace supplies the live provider key");
    expect(getByokPrimer().title).toBe("What BYOK means");
    expect(primer[0]?.detail).toContain("Access stays limited");
    expect(primer[1]?.detail).toContain("Managed usage stays on approved plans");
  });

  it("explains workspace activation truth without overpromising a picker", () => {
    expect(getActivationCopy({ currentWorkspaceId: null, workspaces: [] })).toMatchObject({
      title: "Workspace activation",
    });

    expect(
      getActivationCopy({
        currentWorkspaceId: "workspace_1",
        workspaces: [
          { id: "workspace_1", name: "Primary", status: "active" },
          { id: "workspace_2", name: "Pilot", status: "suspended" },
        ],
      }),
    ).toMatchObject({
      title: "Workspace ready",
    });

    expect(
      getActivationCopy({
        currentWorkspaceId: null,
        workspaces: [
          { id: "workspace_1", name: "Primary", status: "active" },
          { id: "workspace_2", name: "Pilot", status: "suspended" },
        ],
      }).detail,
    ).toContain("first active workspace");
    expect(
      getActivationCopy({
        currentWorkspaceId: "workspace_1",
        workspaces: [
          { id: "workspace_1", name: "Primary", status: "active" },
          { id: "workspace_2", name: "Pilot", status: "suspended" },
        ],
      }).detail,
    ).toContain("access and provider details together");
  });
});
