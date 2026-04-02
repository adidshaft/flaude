import { describe, expect, it } from "vitest";
import {
  getAuthLegalLinks,
  getAuthMethodLabel,
  getAuthProviderButtonLabel,
  getAuthProviderSummary,
} from "./auth";

describe("auth helpers", () => {
  it("keeps the auth surface labels compact and truthful", () => {
    expect(getAuthMethodLabel("apple")).toBe("Signed in with Apple");
    expect(getAuthMethodLabel("google")).toBe("Signed in with Google");
    expect(getAuthMethodLabel("password")).toBe("Signed in with email");
    expect(getAuthProviderButtonLabel("apple")).toBe("Continue with Apple");
    expect(getAuthProviderButtonLabel("google")).toBe("Continue with Google");
  });

  it("keeps the provider summary and legal links readable", () => {
    expect(getAuthProviderSummary("apple")).toContain("Apple");
    expect(getAuthProviderSummary("google")).toContain("Google");
    expect(getAuthProviderSummary("password")).toContain("Email and password");

    const links = getAuthLegalLinks();
    expect(links).toHaveLength(2);
    expect(links[0]?.label).toBe("Privacy Policy");
    expect(links[1]?.label).toBe("Terms of Service");
    expect(links[0]?.url).toMatch(/^https:\/\//);
  });
});
