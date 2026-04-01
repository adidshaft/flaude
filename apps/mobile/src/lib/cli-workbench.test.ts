import { describe, expect, it } from "vitest";
import { buildCliSessionGroups } from "./cli-workbench";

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
});
