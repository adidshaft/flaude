import { describe, expect, it } from "vitest";
import {
  buildProjectThreadGroups,
  buildPrimaryThreadShortlist,
  filterProjectThreadGroups,
  getLinkedTerminalSessionsForChat,
  getRecentDeploymentsForProject,
  resolveLinkedTerminalJumpTarget,
  toggleCollapsedGroup,
  workspaceThreadGroupId,
} from "./chat-workspace";

describe("chat workspace helpers", () => {
  it("groups threads by project and keeps workspace threads separate", () => {
    const groups = buildProjectThreadGroups(
      [
        {
          createdAt: "2026-03-31T08:00:00.000Z",
          id: "project_1",
          name: "App",
          previewUrl: null,
          type: "website",
          workspaceId: "workspace_1",
        },
      ],
      [
        {
          conversationMode: "planning",
          createdAt: "2026-04-01T09:00:00.000Z",
          id: "chat_1",
          modelId: "gpt-5.4",
          projectId: "project_1",
          providerId: "openai",
          title: "Feature thread",
          updatedAt: "2026-04-01T10:00:00.000Z",
          workspaceId: "workspace_1",
        },
        {
          conversationMode: "planning",
          createdAt: "2026-04-01T08:00:00.000Z",
          id: "chat_2",
          modelId: "gpt-5.4",
          projectId: null,
          providerId: "openai",
          title: "Workspace thread",
          updatedAt: "2026-04-01T08:30:00.000Z",
          workspaceId: "workspace_1",
        },
      ],
    );

    expect(groups[0]?.projectId).toBe("project_1");
    expect(groups[1]?.groupId).toBe(workspaceThreadGroupId);
  });

  it("toggles collapsed project state", () => {
    expect(toggleCollapsedGroup([], "project_1")).toEqual(["project_1"]);
    expect(toggleCollapsedGroup(["project_1"], "project_1")).toEqual([]);
  });

  it("finds terminal sessions linked to the current chat", () => {
    expect(
      getLinkedTerminalSessionsForChat(
        "chat_1",
        [
          {
            approvalState: "not_required",
            attemptCount: 1,
            chatSessionId: "chat_1",
            command: "ls",
            createdAt: "2026-04-01T10:00:00.000Z",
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
            status: "running",
            terminalSessionId: "terminal_1",
            type: "sandbox_command",
            updatedAt: "2026-04-01T10:02:00.000Z",
            workspaceId: "workspace_1",
          },
        ],
        [
          {
            createdAt: "2026-04-01T10:00:00.000Z",
            currentJobId: "job_1",
            id: "terminal_1",
            lastCommandAt: "2026-04-01T10:01:00.000Z",
            projectId: "project_1",
            status: "running",
            title: "Debug tab",
            updatedAt: "2026-04-01T10:02:00.000Z",
            workspaceId: "workspace_1",
          },
        ],
      ),
    ).toHaveLength(1);
  });

  it("returns recent build and deploy jobs for the selected project", () => {
    const jobs = getRecentDeploymentsForProject("project_1", [
      {
        approvalState: "not_required",
        attemptCount: 1,
        chatSessionId: null,
        command: "deploy",
        createdAt: "2026-04-01T10:00:00.000Z",
        errorCode: null,
        errorMessage: null,
        finishedAt: null,
        id: "job_deploy",
        lastHeartbeatAt: null,
        leaseExpiresAt: null,
        leaseOwner: null,
        modelId: null,
        payload: {},
        projectId: "project_1",
        providerId: null,
        requestedBy: "user_1",
        startedAt: null,
        status: "running",
        terminalSessionId: null,
        type: "deploy",
        updatedAt: "2026-04-01T10:05:00.000Z",
        workspaceId: "workspace_1",
      },
    ]);

    expect(jobs[0]?.id).toBe("job_deploy");
  });

  it("filters grouped threads by project or thread query", () => {
    const groups = buildProjectThreadGroups(
      [
        {
          createdAt: "2026-03-31T08:00:00.000Z",
          id: "project_1",
          name: "Website",
          previewUrl: null,
          type: "website",
          workspaceId: "workspace_1",
        },
      ],
      [
        {
          conversationMode: "planning",
          createdAt: "2026-04-01T09:00:00.000Z",
          id: "chat_1",
          modelId: "gpt-5.4",
          projectId: "project_1",
          providerId: "openai",
          title: "Deploy follow-up",
          updatedAt: "2026-04-01T10:00:00.000Z",
          workspaceId: "workspace_1",
        },
      ],
    );

    expect(filterProjectThreadGroups(groups, "deploy")[0]?.threads[0]?.id).toBe("chat_1");
    expect(filterProjectThreadGroups(groups, "website")[0]?.groupId).toBe("project_1");
  });

  it("builds a compact shortlist that keeps the current thread first", () => {
    const groups = buildProjectThreadGroups(
      [
        {
          createdAt: "2026-03-31T08:00:00.000Z",
          id: "project_1",
          name: "App",
          previewUrl: null,
          type: "website",
          workspaceId: "workspace_1",
        },
      ],
      [
        {
          conversationMode: "planning",
          createdAt: "2026-04-01T09:00:00.000Z",
          id: "chat_1",
          modelId: "gpt-5.4",
          projectId: "project_1",
          providerId: "openai",
          title: "Older thread",
          updatedAt: "2026-04-01T09:30:00.000Z",
          workspaceId: "workspace_1",
        },
        {
          conversationMode: "planning",
          createdAt: "2026-04-01T10:00:00.000Z",
          id: "chat_2",
          modelId: "gpt-5.4",
          projectId: "project_1",
          providerId: "openai",
          title: "Current thread",
          updatedAt: "2026-04-01T10:30:00.000Z",
          workspaceId: "workspace_1",
        },
      ],
    );

    expect(buildPrimaryThreadShortlist(groups, "chat_1", 2).map((entry) => entry.thread.id)).toEqual([
      "chat_1",
      "chat_2",
    ]);
  });

  it("falls back to the freshest threads when no current thread is selected", () => {
    const groups = buildProjectThreadGroups(
      [
        {
          createdAt: "2026-03-31T08:00:00.000Z",
          id: "project_1",
          name: "App",
          previewUrl: null,
          type: "website",
          workspaceId: "workspace_1",
        },
      ],
      [
        {
          conversationMode: "planning",
          createdAt: "2026-04-01T08:00:00.000Z",
          id: "chat_old",
          modelId: "gpt-5.4",
          projectId: "project_1",
          providerId: "openai",
          title: "Older thread",
          updatedAt: "2026-04-01T08:30:00.000Z",
          workspaceId: "workspace_1",
        },
        {
          conversationMode: "planning",
          createdAt: "2026-04-01T09:00:00.000Z",
          id: "chat_new",
          modelId: "gpt-5.4",
          projectId: "project_1",
          providerId: "openai",
          title: "Newer thread",
          updatedAt: "2026-04-01T09:30:00.000Z",
          workspaceId: "workspace_1",
        },
      ],
    );

    expect(buildPrimaryThreadShortlist(groups, null, 1)[0]?.thread.id).toBe("chat_new");
  });

  it("prefers a running linked terminal and requires explicit selection when multiple sessions are linked", () => {
    const resolution = resolveLinkedTerminalJumpTarget([
      {
        createdAt: "2026-04-01T09:00:00.000Z",
        currentJobId: null,
        id: "terminal_idle",
        lastCommandAt: "2026-04-01T09:10:00.000Z",
        projectId: "project_1",
        status: "idle",
        title: "Idle tab",
        updatedAt: "2026-04-01T09:10:00.000Z",
        workspaceId: "workspace_1",
      },
      {
        createdAt: "2026-04-01T10:00:00.000Z",
        currentJobId: "job_1",
        id: "terminal_running",
        lastCommandAt: "2026-04-01T10:30:00.000Z",
        projectId: "project_1",
        status: "running",
        title: "Running tab",
        updatedAt: "2026-04-01T10:31:00.000Z",
        workspaceId: "workspace_1",
      },
    ]);

    expect(resolution).toMatchObject({
      activeCount: 1,
      kind: "multiple",
      session: { id: "terminal_running" },
      sessionCount: 2,
    });
  });

  it("returns an empty linked-terminal state when nothing is attached", () => {
    expect(resolveLinkedTerminalJumpTarget([])).toMatchObject({
      activeCount: 0,
      kind: "none",
      session: null,
      sessionCount: 0,
    });
  });
});
