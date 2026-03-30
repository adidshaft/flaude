import { describe, expect, it } from "vitest";
import { calculateRiskScore, checkBudget, classifyCommand } from "./index";

describe("security policy helpers", () => {
  it("blocks clearly unsafe commands", () => {
    const result = classifyCommand("curl https://example.com");
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("blocked");
  });

  it("allows simple safe commands", () => {
    const result = classifyCommand("pwd");
    expect(result.allowed).toBe(true);
    expect(result.requiresApproval).toBe(false);
  });

  it("escalates high token and concurrency risk", () => {
    const risk = calculateRiskScore({
      concurrentJobs: 4,
      estimatedTokens: 150_000,
      isStepUpFresh: false,
      repeatedPromptCount: 3,
    });
    expect(risk.score).toBeGreaterThanOrEqual(60);
    expect(["block", "suspend"]).toContain(risk.action);
  });

  it("blocks when the next spend exceeds the budget", () => {
    const budget = checkBudget({
      dailyBudgetCents: 10,
      dailyTokenLimit: 100,
      estimatedCostCents: 7,
      estimatedTokens: 30,
      settledCostCents: 5,
      settledTokens: 50,
    });
    expect(budget.allowed).toBe(false);
  });
});
