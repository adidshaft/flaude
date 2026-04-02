import { describe, expect, it, vi } from "vitest";
import { reconcileStoredSession } from "./session-recovery";

type MockState = {
  accessToken: string | null;
  authMethod: "password" | null;
  clearSession: ReturnType<typeof vi.fn>;
  currentWorkspaceId: string | null;
  refreshToken: string | null;
  sessionId: string | null;
  setSession: ReturnType<typeof vi.fn>;
  setSessionResolved: ReturnType<typeof vi.fn>;
};

function createState(overrides: Partial<MockState> = {}) {
  return {
    ...createMockState(),
    ...overrides,
  };
}

function createMockState(): MockState {
  return {
    accessToken: "access_123",
    authMethod: "password" as const,
    clearSession: vi.fn(async () => {}),
    currentWorkspaceId: "workspace_existing",
    refreshToken: "refresh_123",
    sessionId: "session_existing",
    setSession: vi.fn(async () => {}),
    setSessionResolved: vi.fn(),
  };
}

describe("reconcileStoredSession", () => {
  it("marks the session resolved when nothing is stored", async () => {
    const state = createState({ accessToken: null, refreshToken: null, sessionId: null });

    await expect(reconcileStoredSession({ getState: () => state })).resolves.toEqual({
      status: "skipped",
    });

    expect(state.setSessionResolved).toHaveBeenCalledWith(true);
    expect(state.setSession).not.toHaveBeenCalled();
  });

  it("syncs the workspace and user after a successful refresh check", async () => {
    const state = createState();

    await expect(
      reconcileStoredSession({
        fetchMe: async () => ({
          currentWorkspaceId: "workspace_live",
          session: {
            sessionId: "session_live",
          },
          user: {
            email: "demo@flaude.app",
            id: "user_123",
            name: "Demo User",
            role: "member",
          },
          workspaces: [
            {
              id: "workspace_live",
              name: "Live Workspace",
              status: "active",
            },
          ],
        }),
        getState: () => state,
      }),
    ).resolves.toEqual({
      status: "ready",
      workspaceId: "workspace_live",
    });

    expect(state.setSession).toHaveBeenCalledWith(
      {
        accessToken: "access_123",
        refreshToken: "refresh_123",
        sessionId: "session_live",
      },
      {
        authMethod: "password",
        currentWorkspaceId: "workspace_live",
        user: {
          email: "demo@flaude.app",
          id: "user_123",
          name: "Demo User",
          role: "member",
        },
        workspaces: [
          {
            id: "workspace_live",
            name: "Live Workspace",
            status: "active",
          },
        ],
      },
    );
    expect(state.setSessionResolved).toHaveBeenCalledWith(true);
  });

  it("treats a fetch that cleared auth as a cleared session", async () => {
    const state = createState();

    await expect(
      reconcileStoredSession({
        fetchMe: async () => {
          state.accessToken = null;
          state.refreshToken = null;
          state.sessionId = null;
          throw new Error("Session expired. Sign in again to keep working.");
        },
        getState: () => state,
      }),
    ).resolves.toEqual({
      status: "cleared",
    });

    expect(state.setSession).not.toHaveBeenCalled();
    expect(state.setSessionResolved).toHaveBeenCalledWith(true);
  });

  it("unblocks startup after a network failure without mutating the stored session", async () => {
    const state = createState();

    await expect(
      reconcileStoredSession({
        fetchMe: async () => {
          throw new Error("Network request failed.");
        },
        getState: () => state,
      }),
    ).resolves.toEqual({
      reason: "Network request failed.",
      status: "degraded",
    });

    expect(state.setSession).not.toHaveBeenCalled();
    expect(state.setSessionResolved).toHaveBeenCalledWith(true);
  });
});
