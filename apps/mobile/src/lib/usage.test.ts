import { describe, expect, it } from "vitest";
import {
  buildUsageHeadline,
  buildUsageSettlementSummary,
  calculateUsageProgress,
  describeUsageSettlement,
  formatCurrencyCents,
  getBillingAccessLabel,
  getBillingConsequenceLabel,
  getBillingCreditLabel,
  getBillingLaunchLabel,
  getBillingLaneLabel,
  getBillingNextActionLabel,
  getBillingStatusLabel,
  getBillingSummaryTone,
  getBillingUpgradeLabel,
  getUsageEntryAmountLabel,
  getUsageEntryStatusLabel,
  getUsageEntryTruthLabel,
  getThresholdTone,
  sortBreakdownRows,
} from "./usage";

describe("usage helpers", () => {
  it("formats cents as currency", () => {
    expect(formatCurrencyCents(250)).toBe("$2.50");
  });

  it("maps threshold states to tones", () => {
    expect(getThresholdTone("healthy")).toBe("primary");
    expect(getThresholdTone("warning")).toBe("warning");
    expect(getThresholdTone("blocked")).toBe("danger");
  });

  it("calculates progress ratios safely", () => {
    expect(
      calculateUsageProgress({
        dailyBudgetCents: 1000,
        dailyTokenLimit: 100,
        estimatedCostCents: 500,
        estimatedTokens: 80,
        settledCostCents: 250,
        settledTokens: 25,
      }),
    ).toEqual({
      budgetRatio: 0.25,
      tokenRatio: 0.25,
    });
  });

  it("sorts breakdown rows by actual cost", () => {
    const rows = sortBreakdownRows([
      {
        actualCostCents: 50,
        actualTokens: 10,
        category: "build",
        estimateCostCents: 50,
        estimateTokens: 10,
        pendingCount: 0,
        settledCount: 1,
      },
      {
        actualCostCents: 120,
        actualTokens: 20,
        category: "chat",
        estimateCostCents: 120,
        estimateTokens: 20,
        pendingCount: 0,
        settledCount: 2,
      },
    ]);

    expect(rows[0]?.category).toBe("chat");
  });

  it("builds a readable usage headline", () => {
    expect(
      buildUsageHeadline(
        {
          dailyBudgetCents: 1000,
          dailyTokenLimit: 1000,
          estimatedCostCents: 500,
          estimatedTokens: 400,
          settledCostCents: 300,
          settledTokens: 200,
        },
        {
          budgetRemainingCents: 700,
          budgetState: "healthy",
          tokenState: "warning",
          tokensRemaining: 800,
        },
      ),
    ).toContain("$7.00");
  });

  it("describes whether usage is fully settled", () => {
    expect(
      buildUsageSettlementSummary({
        costDriftCents: 0,
        pendingEntries: 0,
        pendingEstimatedCostCents: 0,
        pendingEstimatedTokens: 0,
        settledEntries: 3,
        tokenDrift: 0,
      }),
    ).toContain("All visible usage is settled");

    expect(
      buildUsageSettlementSummary({
        costDriftCents: 12,
        pendingEntries: 2,
        pendingEstimatedCostCents: 43,
        pendingEstimatedTokens: 100,
        settledEntries: 1,
        tokenDrift: 9,
      }),
    ).toContain("2 pending entries");
  });

  it("describes settled versus pending cost posture together", () => {
    expect(
      describeUsageSettlement(
        {
          dailyBudgetCents: 1000,
          dailyTokenLimit: 1000,
          estimatedCostCents: 500,
          estimatedTokens: 400,
          settledCostCents: 300,
          settledTokens: 200,
        },
        {
          costDriftCents: 12,
          pendingEntries: 2,
          pendingEstimatedCostCents: 43,
          pendingEstimatedTokens: 100,
          settledEntries: 1,
          tokenDrift: 9,
        },
      ),
    ).toContain("$0.43 still pending");
  });

  it("keeps estimated and settled usage labels distinct", () => {
    expect(
      getUsageEntryStatusLabel({
        actualCostCents: 25,
        category: "chat",
        estimateCostCents: 30,
        metadata: { settlementSource: "estimated_fallback" },
        status: "estimated",
      }),
    ).toBe("Estimated fallback");

    expect(
      getUsageEntryAmountLabel({
        actualCostCents: 25,
        category: "chat",
        estimateCostCents: 30,
        metadata: {},
        status: "estimated",
      }),
    ).toBe("$0.30 estimated");

    expect(
      getUsageEntryTruthLabel({
        actualCostCents: 25,
        estimateCostCents: 30,
        status: "settled",
      }),
    ).toBe("$0.25 settled");
  });

  it("treats reversed usage entries as removed from forecast", () => {
    expect(
      getUsageEntryStatusLabel({
        actualCostCents: 0,
        category: "run",
        estimateCostCents: 20,
        metadata: {},
        status: "reversed",
      }),
    ).toBe("Reversed");

    expect(
      getUsageEntryAmountLabel({
        actualCostCents: 0,
        category: "run",
        estimateCostCents: 20,
        metadata: {},
        status: "reversed",
      }),
    ).toBe("Removed from forecast");

    expect(
      getUsageEntryTruthLabel({
        actualCostCents: 0,
        estimateCostCents: 20,
        status: "reversed",
      }),
    ).toBe("Reversed");
  });

  it("keeps billing posture readable and truthful", () => {
    expect(
      getBillingLaneLabel({
        billingStatus: "beta",
        entitlements: {
          allowBuilds: true,
          allowByok: true,
          allowCli: true,
          allowDeploys: true,
          allowManagedProviders: false,
          billingLane: "operator_beta",
          launchStage: "beta",
          planId: "beta_byok",
          planLabel: "Beta BYOK",
        },
        lowCreditWarningCents: 300,
        managedCreditBalanceCents: 0,
        managedCreditCommittedCents: 0,
        managedCreditState: "included",
        managedCreditsRemainingCents: 0,
        planNotice: "Operator beta lane.",
        upgradeChannel: "operator_admin",
      }),
    ).toBe("Operator-gated beta");

    expect(
      getBillingCreditLabel({
        billingStatus: "active",
        entitlements: {
          allowBuilds: true,
          allowByok: true,
          allowCli: true,
          allowDeploys: true,
          allowManagedProviders: true,
          billingLane: "managed_hybrid",
          launchStage: "ready",
          planId: "pilot_managed",
          planLabel: "Pilot Managed",
        },
        lowCreditWarningCents: 500,
        managedCreditBalanceCents: 5000,
        managedCreditCommittedCents: 1200,
        managedCreditState: "warning",
        managedCreditsRemainingCents: 3800,
        planNotice: "Low credits.",
        upgradeChannel: "operator_admin",
      }),
    ).toContain("committed usage");

    expect(
      getBillingSummaryTone({
        billingStatus: "past_due",
        entitlements: {
          allowBuilds: true,
          allowByok: true,
          allowCli: true,
          allowDeploys: true,
          allowManagedProviders: true,
          billingLane: "managed_hybrid",
          launchStage: "ready",
          planId: "pilot_managed",
          planLabel: "Pilot Managed",
        },
        lowCreditWarningCents: 500,
        managedCreditBalanceCents: 5000,
        managedCreditCommittedCents: 1200,
        managedCreditState: "healthy",
        managedCreditsRemainingCents: 3800,
        planNotice: "Past due.",
        upgradeChannel: "operator_admin",
      }),
    ).toBe("danger");
  });

  it("surfaces billing status, launch state, and upgrade path labels", () => {
    const billing = {
      billingStatus: "restricted" as const,
      entitlements: {
        allowBuilds: true,
        allowByok: true,
        allowCli: true,
        allowDeploys: true,
        allowManagedProviders: true,
        billingLane: "enterprise" as const,
        launchStage: "gated" as const,
        planId: "enterprise" as const,
        planLabel: "Enterprise",
      },
      lowCreditWarningCents: 1000,
      managedCreditBalanceCents: 12000,
      managedCreditCommittedCents: 4000,
      managedCreditState: "healthy" as const,
      managedCreditsRemainingCents: 8000,
      planNotice: "Operator approval required.",
      upgradeChannel: "web_contact" as const,
    };

    expect(getBillingStatusLabel(billing)).toBe("Restricted");
    expect(getBillingLaunchLabel(billing)).toBe("Operator gated");
    expect(getBillingUpgradeLabel(billing)).toBe("Contact sales");
    expect(getBillingAccessLabel(billing)).toBe("Restricted");
    expect(getBillingConsequenceLabel(billing)).toContain("blocked");
    expect(getBillingNextActionLabel(billing)).toContain("approved web or operator channel");
  });

  it("labels beta launch posture as operator-gated rather than self-serve", () => {
    expect(
      getBillingLaunchLabel({
        billingStatus: "beta",
        entitlements: {
          allowBuilds: true,
          allowByok: true,
          allowCli: true,
          allowDeploys: true,
          allowManagedProviders: false,
          billingLane: "operator_beta",
          launchStage: "beta",
          planId: "beta_byok",
          planLabel: "Beta BYOK",
        },
        lowCreditWarningCents: 0,
        managedCreditBalanceCents: 0,
        managedCreditCommittedCents: 0,
        managedCreditState: "included",
        managedCreditsRemainingCents: 0,
        planNotice: "Operator beta lane.",
        upgradeChannel: "not_available_in_app",
      }),
    ).toBe("Operator-gated beta");
  });

  it("explains consequences and next actions for beta and managed-credit limits", () => {
    const betaBilling = {
      billingStatus: "beta" as const,
      entitlements: {
        allowBuilds: true,
        allowByok: true,
        allowCli: true,
        allowDeploys: true,
        allowManagedProviders: false,
        billingLane: "operator_beta" as const,
        launchStage: "beta" as const,
        planId: "beta_byok" as const,
        planLabel: "Beta BYOK",
      },
      lowCreditWarningCents: 0,
      managedCreditBalanceCents: 0,
      managedCreditCommittedCents: 0,
      managedCreditState: "included" as const,
      managedCreditsRemainingCents: 0,
      planNotice: "Operator beta lane.",
      upgradeChannel: "not_available_in_app" as const,
    };

    expect(getBillingConsequenceLabel(betaBilling)).toContain("BYOK-only live access");
    expect(getBillingNextActionLabel(betaBilling)).toContain("No upgrade or purchase flow exists in the app");

    const blockedManagedBilling = {
      ...betaBilling,
      billingStatus: "active" as const,
      entitlements: {
        ...betaBilling.entitlements,
        allowManagedProviders: true,
        billingLane: "managed_hybrid" as const,
        launchStage: "gated" as const,
        planId: "pilot_managed" as const,
        planLabel: "Pilot Managed",
      },
      lowCreditWarningCents: 500,
      managedCreditBalanceCents: 5000,
      managedCreditCommittedCents: 5000,
      managedCreditState: "blocked" as const,
      managedCreditsRemainingCents: 0,
      planNotice: "Managed credits exhausted.",
      upgradeChannel: "operator_admin" as const,
    };

    expect(getBillingConsequenceLabel(blockedManagedBilling)).toContain("exhausted its managed credits");
    expect(getBillingNextActionLabel(blockedManagedBilling)).toContain("workspace admin or Flaude operator");
  });
});
