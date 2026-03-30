import { describe, expect, it } from "vitest";
import { formatMoney, summarizeJobs, summarizeUsage, summarizeUsageEntries } from "./dashboard";

describe("mobile dashboard helpers", () => {
  it("summarizes usage with clear budget and token posture", () => {
    const summary = summarizeUsage({
      dailyBudgetCents: 1_000,
      dailyTokenLimit: 1_000,
      estimatedCostCents: 930,
      estimatedTokens: 920,
      settledCostCents: 850,
      settledTokens: 850,
    });

    expect(summary.budgetState).toBe("warning");
    expect(summary.tokenState).toBe("warning");
    expect(summary.budgetRemainingCents).toBe(70);
    expect(summary.overspendCents).toBe(80);
    expect(summary.forecastCostCents).toBe(930);
    expect(summary.forecastTokens).toBe(920);
    expect(formatMoney(summary.settledCostCents)).toBe("$8.50");
  });

  it("summarizes jobs by activity and recency", () => {
    const jobs = summarizeJobs([
      { command: "npm test", createdAt: "2026-03-30T10:00:00.000Z", id: "job_2", status: "succeeded", type: "build" },
      {
        command: "kill",
        createdAt: "2026-03-30T11:30:00.000Z",
        id: "job_4",
        status: "canceling",
        type: "sandbox_command",
      },
      {
        command: "ls",
        createdAt: "2026-03-30T12:00:00.000Z",
        id: "job_1",
        status: "running",
        type: "sandbox_command",
      },
      {
        command: "deploy",
        createdAt: "2026-03-29T12:00:00.000Z",
        id: "job_3",
        status: "failed",
        type: "deploy",
      },
    ]);

    expect(jobs.activeCount).toBe(2);
    expect(jobs.failedCount).toBe(1);
    expect(jobs.completedCount).toBe(1);
    expect(jobs.latestJob?.id).toBe("job_1");
  });

  it("groups usage entries by category", () => {
    const groups = summarizeUsageEntries([
      { actualCostCents: 10, category: "chat", createdAt: "2026-03-30T10:00:00.000Z", id: "entry_1", providerId: "openai", status: "settled" },
      { actualCostCents: 25, category: "build", createdAt: "2026-03-30T11:00:00.000Z", id: "entry_2", providerId: null, status: "pending" },
      { actualCostCents: 5, category: "chat", createdAt: "2026-03-30T12:00:00.000Z", id: "entry_3", providerId: "anthropic", status: "settled" },
    ]);

    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ category: "build", actualCostCents: 25, count: 1 });
    expect(groups[1]).toMatchObject({ category: "chat", actualCostCents: 15, count: 2, providerCount: 2 });
  });
});
