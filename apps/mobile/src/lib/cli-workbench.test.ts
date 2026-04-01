import { describe, expect, it } from "vitest";
import { buildCliSessionGroups, buildRecentCommandSuggestions, buildVisibleSessionStrip } from "./cli-workbench";

describe("cli workbench helpers", () => {
  it("splits active, idle, recent, and archived sessions", () => {
    const groups = buildCliSessionGroups([
      {
        createdAt: "2026-04-01T08:00:00.000Z",
        currentJobId: null,
        id: "terminal_idle",
        lastCommandAt: "2026-04-01T09:00:00.000Z",
        projectId: "project_1",
        status: "idle",
        title: "Idle tab",
        updatedAt: "2026-04-01T09:00:00.000Z",
        workspaceId: "workspace_1",
      },
      {
        createdAt: "2026-04-01T10:00:00.000Z",
        currentJobId: "job_1",
        id: "terminal_running",
        lastCommandAt: "2026-04-01T11:00:00.000Z",
        projectId: "project_1",
        status: "running",
        title: "Running tab",
        updatedAt: "2026-04-01T11:00:00.000Z",
        workspaceId: "workspace_1",
      },
      {
        createdAt: "2026-04-01T06:00:00.000Z",
        currentJobId: null,
        id: "terminal_archived",
        lastCommandAt: "2026-04-01T06:30:00.000Z",
        projectId: "project_1",
        status: "archived",
        title: "Archived tab",
        updatedAt: "2026-04-01T06:40:00.000Z",
        workspaceId: "workspace_1",
      },
    ]);

    expect(groups.active.map((session) => session.id)).toEqual(["terminal_running"]);
    expect(groups.idle.map((session) => session.id)).toEqual(["terminal_idle"]);
    expect(groups.archived.map((session) => session.id)).toEqual(["terminal_archived"]);
    expect(groups.recent.map((session) => session.id)).toEqual(["terminal_running", "terminal_idle"]);
  });

  it("deduplicates and returns recent command suggestions", () => {
    const suggestions = buildRecentCommandSuggestions([
      {
        approvalState: "not_required",
        attemptCount: 1,
        chatSessionId: null,
        command: "pnpm test",
        createdAt: "2026-04-01T11:00:00.000Z",
        errorCode: null,
        errorMessage: null,
        finishedAt: null,
        id: "job_1",
        lastHeartbeatAt: null,
        leaseExpiresAt: null,
        leaseOwner: null,
        modelId: null,
        payload: {},
        projectId: "project_1",
        providerId: null,
        requestedBy: "user_1",
        startedAt: null,
        status: "failed",
        terminalSessionId: "terminal_1",
        type: "sandbox_command",
        updatedAt: "2026-04-01T11:02:00.000Z",
        workspaceId: "workspace_1",
      },
      {
        approvalState: "not_required",
        attemptCount: 1,
        chatSessionId: null,
        command: "pnpm test",
        createdAt: "2026-04-01T10:00:00.000Z",
        errorCode: null,
        errorMessage: null,
        finishedAt: null,
        id: "job_2",
        lastHeartbeatAt: null,
        leaseExpiresAt: null,
        leaseOwner: null,
        modelId: null,
        payload: {},
        projectId: "project_1",
        providerId: null,
        requestedBy: "user_1",
        startedAt: null,
        status: "succeeded",
        terminalSessionId: "terminal_1",
        type: "sandbox_command",
        updatedAt: "2026-04-01T10:05:00.000Z",
        workspaceId: "workspace_1",
      },
      {
        approvalState: "not_required",
        attemptCount: 1,
        chatSessionId: null,
        command: "git status",
        createdAt: "2026-04-01T09:00:00.000Z",
        errorCode: null,
        errorMessage: null,
        finishedAt: null,
        id: "job_3",
        lastHeartbeatAt: null,
        leaseExpiresAt: null,
        leaseOwner: null,
        modelId: null,
        payload: {},
        projectId: "project_1",
        providerId: null,
        requestedBy: "user_1",
        startedAt: null,
        status: "succeeded",
        terminalSessionId: "terminal_1",
        type: "sandbox_command",
        updatedAt: "2026-04-01T09:05:00.000Z",
        workspaceId: "workspace_1",
      },
    ]);

    expect(suggestions).toEqual(["pnpm test", "git status"]);
  });

  it("keeps the selected session visible in a compact strip and reports overflow", () => {
    const result = buildVisibleSessionStrip(
      [
        {
          createdAt: "2026-04-01T08:00:00.000Z",
          currentJobId: null,
          id: "terminal_1",
          lastCommandAt: "2026-04-01T09:00:00.000Z",
          projectId: "project_1",
          status: "idle",
          title: "One",
          updatedAt: "2026-04-01T09:00:00.000Z",
          workspaceId: "workspace_1",
        },
        {
          createdAt: "2026-04-01T08:10:00.000Z",
          currentJobId: null,
          id: "terminal_2",
          lastCommandAt: "2026-04-01T09:10:00.000Z",
          projectId: "project_1",
          status: "idle",
          title: "Two",
          updatedAt: "2026-04-01T09:10:00.000Z",
          workspaceId: "workspace_1",
        },
        {
          createdAt: "2026-04-01T08:20:00.000Z",
          currentJobId: null,
          id: "terminal_3",
          lastCommandAt: "2026-04-01T09:20:00.000Z",
          projectId: "project_1",
          status: "idle",
          title: "Three",
          updatedAt: "2026-04-01T09:20:00.000Z",
          workspaceId: "workspace_1",
        },
      ],
      "terminal_3",
      2,
    );

    expect(result.visible.map((session) => session.id)).toEqual(["terminal_3", "terminal_1"]);
    expect(result.overflowCount).toBe(1);
  });
});
