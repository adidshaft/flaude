import { describe, expect, it } from "vitest";
import { calculateContextBudget, getModelCatalog, estimateTokens } from "./index";

describe("runtime helpers", () => {
  it("calculates a conservative usable context", () => {
    const budget = calculateContextBudget({
      modelLimit: 200_000,
      reservedOutput: 20_000,
      retrievalBudget: 5_000,
      systemPromptBudget: 4_000,
      toolSchemaBudget: 3_000,
    });

    expect(budget.usableContext).toBeLessThan(200_000);
    expect(budget.safetyMargin).toBeGreaterThan(0);
  });

  it("marks unconfigured providers as disabled", () => {
    const models = getModelCatalog({ forceMock: true });
    expect(models.find((model) => model.providerId === "mock")?.status).toBe("enabled");
    expect(models.find((model) => model.providerId === "openai")?.status).toBe("disabled");
  });

  it("estimates token usage from text length", () => {
    const estimate = estimateTokens(["hello world"]);
    expect(estimate.estimatedInputTokens).toBeGreaterThan(0);
    expect(estimate.estimatedTotalTokens).toBeGreaterThan(estimate.estimatedInputTokens);
  });
});
