import { describe, expect, it } from "vitest";
import {
  getAuthLegalLinks,
  getAuthMethodLabel,
  getAuthPostureSummary,
} from "./auth";

describe("auth helpers", () => {
  it("keeps the auth surface labels compact and truthful", () => {
    expect(getAuthMethodLabel(null)).toBe("Not signed in");
    expect(getAuthMethodLabel("password")).toBe("Signed in with email and password");
  });

  it("keeps the posture summary and legal links readable", () => {
    expect(getAuthPostureSummary(null)).toContain("invited workspace email and password");
    expect(getAuthPostureSummary("password")).toContain("email and password");

    const links = getAuthLegalLinks("https://api.flaude.app");
    expect(links).toHaveLength(3);
    expect(links[0]?.label).toBe("Privacy Policy");
    expect(links[1]?.label).toBe("Terms of Service");
    expect(links[2]?.label).toBe("Account Deletion");
    expect(links[0]?.url).toBe("https://api.flaude.app/privacy");
    expect(links[1]?.url).toBe("https://api.flaude.app/terms");
    expect(links[2]?.url).toBe("https://api.flaude.app/account-deletion");
  });
});
