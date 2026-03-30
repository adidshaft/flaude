import { describe, expect, it } from "vitest";
import {
  buildUsageHeadline,
  calculateUsageProgress,
  formatCurrencyCents,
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
});
