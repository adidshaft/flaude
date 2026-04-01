import { describe, expect, it } from "vitest";
import type { ApiJob } from "./api";
import {
  buildRestorableSurfaceHref,
  buildSurfaceHref,
  createWorkspaceSelectionRecord,
  emptyWorkspaceSelection,
  getProjectIdForChatSession,
  resolveOpenTerminalSessionIds,
  resolveCanonicalHref,
  resolveSelectedChatSessionId,
  resolveSelectedProjectId,
  resolveSelectedTerminalJobId,
  resolveSelectedTerminalSessionId,
  resolveSurfaceFromHref,
  resolveTerminalRouteRestore,
} from "./work-context";

const jobs = [
  {
    id: "job_terminal",
    status: "succeeded",
    terminalSessionId: null,
  },
  {
    id: "job_running",
    status: "running",
    terminalSessionId: null,
  },
] as ApiJob[];

describe("work context helpers", () => {
  it("keeps a valid preferred project selection", () => {
    expect(resolveSelectedProjectId([{ id: "project_1" }, { id: "project_2" }], "project_2")).toBe(
      "project_2",
    );
  });

  it("falls back to the first available project when the preferred one is stale", () => {
    expect(
      resolveSelectedProjectId([{ id: "project_1" }, { id: "project_2" }], "project_old"),
    ).toBe("project_1");
  });

  it("prefers the most recent matching thread for the selected project", () => {
    expect(
      resolveSelectedChatSessionId(
        [
          { id: "chat_old", projectId: "project_1", updatedAt: "2026-03-31T08:00:00.000Z" },
          { id: "chat_new", projectId: "project_1", updatedAt: "2026-03-31T09:00:00.000Z" },
          { id: "chat_other", projectId: "project_2", updatedAt: "2026-03-31T10:00:00.000Z" },
        ],
        null,
        "project_1",
      ),
    ).toBe("chat_new");
  });

  it("drops thread selection when the selected project no longer has a matching thread", () => {
    expect(
      resolveSelectedChatSessionId(
        [{ id: "chat_other", projectId: "project_2", updatedAt: "2026-03-31T10:00:00.000Z" }],
        "chat_other",
        "project_1",
      ),
    ).toBeNull();
  });

  it("prefers a live terminal job when the preferred one is stale", () => {
    expect(resolveSelectedTerminalJobId(jobs, "job_missing")).toBe("job_running");
  });

  it("falls back to the freshest available terminal tab", () => {
    expect(
      resolveSelectedTerminalSessionId(
        [
          { id: "terminal_old", status: "idle", updatedAt: "2026-04-01T08:00:00.000Z" },
          { id: "terminal_new", status: "running", updatedAt: "2026-04-01T09:00:00.000Z" },
          { id: "terminal_archived", status: "archived", updatedAt: "2026-04-01T10:00:00.000Z" },
        ],
        "terminal_missing",
      ),
    ).toBe("terminal_new");
  });

  it("drops stale open terminal tabs and keeps the selected one visible", () => {
    expect(
      resolveOpenTerminalSessionIds(
        [
          { id: "terminal_1", status: "idle", updatedAt: "2026-04-01T08:00:00.000Z" },
          { id: "terminal_2", status: "running", updatedAt: "2026-04-01T09:00:00.000Z" },
        ],
        ["terminal_missing", "terminal_1"],
        "terminal_2",
      ),
    ).toEqual(["terminal_2", "terminal_1"]);
  });

  it("restores terminal deep links without duplicating an already-open tab", () => {
    expect(
      resolveTerminalRouteRestore({
        jobs: [
          {
            id: "job_1",
            status: "running",
            terminalSessionId: "terminal_2",
          },
        ] as ApiJob[],
        openTerminalSessionIds: ["terminal_2", "terminal_1"],
        params: {
          jobId: "job_1",
          projectId: "project_1",
          terminalSessionId: "terminal_2",
        },
        terminalSessions: [
          { id: "terminal_1", status: "idle", updatedAt: "2026-04-01T08:00:00.000Z" },
          { id: "terminal_2", status: "running", updatedAt: "2026-04-01T09:00:00.000Z" },
        ],
      }),
    ).toEqual({
      openTerminalSessionIds: ["terminal_2", "terminal_1"],
      projectId: "project_1",
      terminalJobId: "job_1",
      terminalSessionId: "terminal_2",
    });
  });

  it("keeps a requested terminal tab visible until sessions finish loading", () => {
    expect(
      resolveTerminalRouteRestore({
        jobs: [],
        openTerminalSessionIds: ["terminal_1"],
        params: {
          terminalSessionId: "terminal_2",
        },
        terminalSessions: [],
      }),
    ).toEqual({
      openTerminalSessionIds: ["terminal_2", "terminal_1"],
      projectId: null,
      terminalJobId: null,
      terminalSessionId: "terminal_2",
    });
  });

  it("maps legacy runs routes into terminal routes", () => {
    expect(resolveCanonicalHref("/(tabs)/runs?jobId=job_1")).toBe("/(tabs)/terminal?jobId=job_1");
    expect(resolveSurfaceFromHref("/(tabs)/runs?jobId=job_1")).toBe("terminal");
  });

  it("builds canonical surface hrefs for the new IA", () => {
    expect(buildSurfaceHref("terminal", { jobId: "job_1" })).toBe("/(tabs)/terminal?jobId=job_1");
    expect(buildSurfaceHref("projects")).toBe("/(tabs)/projects");
    expect(buildSurfaceHref("chat", { chatSessionId: " chat_1 " })).toBe(
      "/(tabs)/chat?chatSessionId=chat_1",
    );
  });

  it("carries project context through chat and terminal transitions", () => {
    expect(
      buildRestorableSurfaceHref("chat", { chatSessionId: "chat_1" }, { projectId: "project_1" }),
    ).toBe("/(tabs)/chat?chatSessionId=chat_1&projectId=project_1");
    expect(
      buildRestorableSurfaceHref("terminal", { jobId: "job_1" }, { projectId: "project_1" }),
    ).toBe("/(tabs)/terminal?jobId=job_1&projectId=project_1");
  });

  it("keeps workspace-scoped selection defaults explicit", () => {
    expect(createWorkspaceSelectionRecord()).toEqual(emptyWorkspaceSelection);
    expect(createWorkspaceSelectionRecord({ collapsedHomeSectionIds: ["cli"] })).toMatchObject({
      collapsedHomeSectionIds: ["cli"],
      homeSectionsCustomized: false,
    });
  });

  it("derives the linked project from the selected thread", () => {
    expect(
      getProjectIdForChatSession(
        [
          { id: "chat_1", projectId: "project_1" },
          { id: "chat_2", projectId: null },
        ],
        "chat_1",
      ),
    ).toBe("project_1");
  });

  it("canonicalizes legacy bare runs routes and ignores external URLs", () => {
    expect(resolveCanonicalHref("/runs?jobId=job_1")).toBe("/terminal?jobId=job_1");
    expect(resolveSurfaceFromHref("https://example.com/(tabs)/runs")).toBeNull();
  });

  it("keeps project detail links on the projects surface", () => {
    expect(resolveSurfaceFromHref("/project/project_1")).toBe("projects");
  });
});
