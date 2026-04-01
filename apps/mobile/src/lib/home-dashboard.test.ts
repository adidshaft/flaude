import { describe, expect, it, vi } from "vitest";
import { buildHomeSnapshot, getDefaultCollapsedHomeSectionIds } from "./home-dashboard";

describe("home dashboard snapshot", () => {
  it("classifies active, blocked, and completed work across the first screen", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-01T12:00:00.000Z"));

    const snapshot = buildHomeSnapshot({
      chatSessions: [
        {
          conversationMode: "planning",
          createdAt: "2026-04-01T09:00:00.000Z",
          id: "chat_1",
          modelId: "gpt-5.4",
          projectId: "project_1",
          providerId: "openai",
          title: "Fix tests",
          updatedAt: "2026-04-01T10:30:00.000Z",
          workspaceId: "workspace_1",
        },
      ],
      jobs: [
        {
          approvalState: "not_required",
          attemptCount: 1,
          chatSessionId: "chat_1",
          command: "pnpm test",
          createdAt: "2026-04-01T11:30:00.000Z",
          errorCode: null,
          errorMessage: null,
          finishedAt: null,
          id: "job_running",
          lastHeartbeatAt: null,
          leaseExpiresAt: null,
          leaseOwner: null,
          modelId: null,
          payload: {},
          projectId: "project_1",
          providerId: null,
          requestedBy: "user_1",
          startedAt: "2026-04-01T11:31:00.000Z",
          status: "running",
          terminalSessionId: "terminal_1",
          type: "sandbox_command",
          updatedAt: "2026-04-01T11:31:30.000Z",
          workspaceId: "workspace_1",
        },
        {
          approvalState: "not_required",
          attemptCount: 1,
          chatSessionId: null,
          command: "deploy",
          createdAt: "2026-04-01T08:00:00.000Z",
          errorCode: null,
          errorMessage: null,
          finishedAt: "2026-04-01T08:10:00.000Z",
          id: "job_done",
          lastHeartbeatAt: null,
          leaseExpiresAt: null,
          leaseOwner: null,
          modelId: null,
          payload: {},
          projectId: "project_1",
          providerId: null,
          requestedBy: "user_1",
          startedAt: "2026-04-01T08:01:00.000Z",
          status: "succeeded",
          terminalSessionId: null,
          type: "deploy",
          updatedAt: "2026-04-01T08:10:00.000Z",
          workspaceId: "workspace_1",
        },
        {
          approvalState: "not_required",
          attemptCount: 1,
          chatSessionId: null,
          command: "cat secret",
          createdAt: "2026-04-01T07:00:00.000Z",
          errorCode: "policy_blocked",
          errorMessage: "blocked",
          finishedAt: "2026-04-01T07:00:02.000Z",
          id: "job_blocked",
          lastHeartbeatAt: null,
          leaseExpiresAt: null,
          leaseOwner: null,
          modelId: null,
          payload: {},
          projectId: "project_1",
          providerId: null,
          requestedBy: "user_1",
          startedAt: "2026-04-01T07:00:01.000Z",
          status: "blocked_by_policy",
          terminalSessionId: null,
          type: "sandbox_command",
          updatedAt: "2026-04-01T07:00:02.000Z",
          workspaceId: "workspace_1",
        },
      ],
      notifications: [{ body: "Build succeeded", id: "note_1", title: "Deploy ready" }],
      projects: [
        {
          createdAt: "2026-03-31T08:00:00.000Z",
          id: "project_1",
          name: "Landing",
          previewUrl: "/preview",
          type: "website",
          workspaceId: "workspace_1",
        },
      ],
      terminalSessions: [
        {
          createdAt: "2026-04-01T10:00:00.000Z",
          currentJobId: "job_running",
          id: "terminal_1",
          lastCommandAt: "2026-04-01T11:30:00.000Z",
          projectId: "project_1",
          status: "running",
          title: "Investigate tests",
          updatedAt: "2026-04-01T11:31:30.000Z",
          workspaceId: "workspace_1",
        },
      ],
      usageSummary: {
        billingStatus: "beta",
        dailyBudgetCents: 2_000,
        dailyTokenLimit: 20_000,
        day: "2026-04-01",
        estimatedCostCents: 550,
        estimatedTokens: 2_100,
        lowCreditWarningCents: 300,
        managedCreditBalanceCents: 0,
        managedCreditCommittedCents: 0,
        planId: "beta_byok",
        settledCostCents: 500,
        settledTokens: 2_000,
        workspaceId: "workspace_1",
      },
      workspace: { id: "workspace_1", name: "Main", planId: "beta_byok", status: "active" },
    });

    expect(snapshot.counts.activeJobs).toBe(1);
    expect(snapshot.counts.activeTerminals).toBe(1);
    expect(snapshot.counts.blocked).toBe(1);
    expect(snapshot.counts.completedLast24h).toBe(2);
    expect(snapshot.recentDeploymentJobs[0]?.id).toBe("job_done");
    expect(snapshot.recentProjects[0]?.project.id).toBe("project_1");
    expect(getDefaultCollapsedHomeSectionIds(snapshot)).toEqual(["last_24h", "projects", "threads"]);

    vi.useRealTimers();
  });
});
