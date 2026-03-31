import { describe, expect, it } from "vitest";
import {
  getActiveJobRefetchInterval,
  getJobsListRefetchInterval,
  getUsageRefetchInterval,
  hasActiveJobs,
  hasUsageSettlementAttention,
  shouldFetchDetailedChatUsage,
} from "./query-policy";

describe("query policy helpers", () => {
  it("detects active jobs from non-terminal statuses", () => {
    expect(hasActiveJobs([{ status: "running" }, { status: "succeeded" }])).toBe(true);
    expect(hasActiveJobs([{ status: "succeeded" }, { status: "failed" }])).toBe(false);
  });

  it("detects usage settlement attention only when needed", () => {
    expect(
      hasUsageSettlementAttention({
        pendingEntries: 0,
        pendingEstimatedCostCents: 0,
        pendingEstimatedTokens: 0,
        costDriftCents: 0,
        tokenDrift: 0,
      }),
    ).toBe(false);
    expect(
      hasUsageSettlementAttention({
        pendingEntries: 1,
      }),
    ).toBe(true);
  });

  it("fetches detailed chat usage only for live mode or active work", () => {
    expect(
      shouldFetchDetailedChatUsage({
        jobs: [{ status: "succeeded" }],
        runtimeMode: "mock",
        screenActive: true,
        workspaceId: "workspace_1",
      }),
    ).toBe(false);

    expect(
      shouldFetchDetailedChatUsage({
        jobs: [{ status: "running" }],
        runtimeMode: "mock",
        screenActive: true,
        workspaceId: "workspace_1",
      }),
    ).toBe(true);

    expect(
      shouldFetchDetailedChatUsage({
        jobs: [],
        runtimeMode: "live",
        screenActive: true,
        workspaceId: "workspace_1",
      }),
    ).toBe(true);
  });

  it("returns bounded polling intervals only when the screen needs them", () => {
    expect(getJobsListRefetchInterval(true, [{ status: "running" }])).toBe(12_000);
    expect(getJobsListRefetchInterval(true, [{ status: "succeeded" }])).toBe(false);

    expect(
      getActiveJobRefetchInterval({
        realtimeConnected: false,
        screenActive: true,
        status: "running",
      }),
    ).toBe(4_000);
    expect(
      getActiveJobRefetchInterval({
        realtimeConnected: true,
        screenActive: true,
        status: "running",
      }),
    ).toBe(false);

    expect(getUsageRefetchInterval(true, { pendingEstimatedCostCents: 50 })).toBe(12_000);
    expect(getUsageRefetchInterval(true, { pendingEstimatedCostCents: 0 })).toBe(false);
  });
});
