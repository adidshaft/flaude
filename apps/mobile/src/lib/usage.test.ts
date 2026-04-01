import { describe, expect, it } from "vitest";
import {
  buildUsageHeadline,
  buildUsageSettlementSummary,
  calculateUsageProgress,
  describeUsageSettlement,
  formatCurrencyCents,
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
});
