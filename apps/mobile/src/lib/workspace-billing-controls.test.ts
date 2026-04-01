import { describe, expect, it } from "vitest";
import {
  describeWorkspaceBillingControlDraft,
  parseRequiredWholeNumberField,
  validateWorkspaceBillingControlDraft,
} from "./workspace-billing-controls";

describe("workspace billing controls helpers", () => {
  it("parses required whole-number fields without silently coercing blanks", () => {
    expect(parseRequiredWholeNumberField("Managed credits", "4200")).toBe(4200);
    expect(() => parseRequiredWholeNumberField("Managed credits", "")).toThrow(
      "Managed credits is required before saving workspace controls.",
    );
    expect(() => parseRequiredWholeNumberField("Managed credits", "42.5")).toThrow(
      "Managed credits must be a whole number.",
    );
  });

  it("rejects managed-credit warnings above the available balance", () => {
    expect(() =>
      validateWorkspaceBillingControlDraft({
        billingStatus: "active",
        lowCreditWarningCents: 5001,
        managedCreditBalanceCents: 5000,
        planId: "pilot_managed",
        status: "active",
      }),
    ).toThrow("Low-credit warning cannot exceed managed credits for a managed-credit plan.");
  });

  it("describes operator consequences for BYOK and managed plans", () => {
    expect(
      describeWorkspaceBillingControlDraft({
        billingStatus: "beta",
        lowCreditWarningCents: 0,
        managedCreditBalanceCents: 1200,
        planId: "beta_byok",
        status: "active",
      }),
    ).toMatchObject({
      guidance: expect.stringContaining("outside the app"),
      summary: expect.stringContaining("BYOK-first beta access"),
      warnings: [expect.stringContaining("Managed credits remain stored")],
    });

    expect(
      describeWorkspaceBillingControlDraft({
        billingStatus: "restricted",
        lowCreditWarningCents: 200,
        managedCreditBalanceCents: 0,
        planId: "team_managed",
        status: "suspended",
      }),
    ).toMatchObject({
      guidance: expect.stringContaining("operator-admin only"),
      summary: expect.stringContaining("team-managed provider access"),
      warnings: expect.arrayContaining([
        expect.stringContaining("blocked"),
        expect.stringContaining("suspended"),
        expect.stringContaining("hard-stop immediately"),
      ]),
    });
  });
});
