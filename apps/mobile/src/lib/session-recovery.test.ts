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

type RecoveryResponse = {
  currentWorkspaceId: string | null;
  session: {
    sessionId: string;
  };
  user: {
    email: string;
    id: string;
    name: string;
    role: string;
  };
  workspaces: Array<{
    id: string;
    name: string;
    status: string;
  }>;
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

  it("skips recovery when a fetch clears auth mid-flight", async () => {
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
      status: "skipped",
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

  it("does not let a stale restore overwrite a newer auth session", async () => {
    const state = createState();
    let resolveFirstFetch: ((value: RecoveryResponse) => void) | null = null;
    const firstFetch = vi.fn(
      () =>
        new Promise<RecoveryResponse>((resolve) => {
          resolveFirstFetch = resolve;
        }),
    );

    const firstRestore = reconcileStoredSession({
      fetchMe: firstFetch,
      getState: () => state,
    });

    state.accessToken = "access_new";
    state.refreshToken = "refresh_new";
    state.sessionId = "session_new";

    await expect(
      reconcileStoredSession({
        fetchMe: async () => ({
          currentWorkspaceId: "workspace_new",
          session: {
            sessionId: "session_new_live",
          },
          user: {
            email: "new@flaude.app",
            id: "user_new",
            name: "New User",
            role: "member",
          },
          workspaces: [
            {
              id: "workspace_new",
              name: "New Workspace",
              status: "active",
            },
          ],
        }),
        getState: () => state,
      }),
    ).resolves.toEqual({
      status: "ready",
      workspaceId: "workspace_new",
    });

    if (!resolveFirstFetch) {
      throw new Error("Expected the first refresh request to stay in flight.");
    }

    const completeFirstFetch: (value: RecoveryResponse) => void = resolveFirstFetch;
    completeFirstFetch({
      currentWorkspaceId: "workspace_old",
      session: {
        sessionId: "session_old",
      },
      user: {
        email: "old@flaude.app",
        id: "user_old",
        name: "Old User",
        role: "member",
      },
      workspaces: [
        {
          id: "workspace_old",
          name: "Old Workspace",
          status: "active",
        },
      ],
    });

    await expect(firstRestore).resolves.toEqual({
      status: "skipped",
    });

    expect(state.setSession).toHaveBeenCalledTimes(1);
    expect(state.setSession).toHaveBeenCalledWith(
      {
        accessToken: "access_new",
        refreshToken: "refresh_new",
        sessionId: "session_new_live",
      },
      expect.objectContaining({
        currentWorkspaceId: "workspace_new",
      }),
    );
  });
});
