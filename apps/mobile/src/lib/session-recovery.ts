import { pickPreferredWorkspaceId } from "./onboarding";
import type { AuthMethod } from "./auth";
import type { WorkspaceSummary } from "../state/session";

type SessionUser = {
  email: string;
  id: string;
  name: string;
  role: string;
};

type SessionRecoveryResponse = {
  currentWorkspaceId: string | null;
  session: {
    sessionId: string;
  };
  user: SessionUser;
  workspaces: WorkspaceSummary[];
};

type SessionRecoveryState = {
  accessToken: string | null;
  authMethod: AuthMethod | null;
  currentWorkspaceId: string | null;
  refreshToken: string | null;
  sessionId: string | null;
  clearSession: (reason?: string | null) => Promise<void>;
  setSession: (
    tokens: {
      accessToken: string | null;
      refreshToken: string | null;
      sessionId: string | null;
    },
    extras: {
      authMethod?: AuthMethod | null;
      currentWorkspaceId?: string | null;
      user?: SessionUser | null;
      workspaces?: WorkspaceSummary[];
    },
  ) => Promise<void>;
  setSessionResolved: (value: boolean) => void;
};

type SessionRecoveryResult =
  | { status: "skipped" }
  | { status: "ready"; workspaceId: string | null }
  | { status: "cleared" }
  | { status: "degraded"; reason: string };

type SessionRecoveryDependencies = {
  fetchMe?: () => Promise<SessionRecoveryResponse>;
  getState?: () => SessionRecoveryState;
};

let recoveryInFlight: Promise<SessionRecoveryResult> | null = null;

function normalizeSessionError(error: unknown) {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  return "Session status could not be refreshed.";
}

export async function reconcileStoredSession(
  dependencies: SessionRecoveryDependencies = {},
): Promise<SessionRecoveryResult> {
  if (recoveryInFlight) {
    return recoveryInFlight;
  }

  let initialState = dependencies.getState?.() ?? null;
  if (initialState && !initialState.accessToken) {
    initialState.setSessionResolved(true);
    return { status: "skipped" };
  }

  let getState = dependencies.getState;
  if (!getState) {
    const { useSessionStore } = await import("../state/session");
    getState = useSessionStore.getState as () => SessionRecoveryState;
    initialState = getState();
  }

  if (!initialState) {
    initialState = getState();
  }

  if (!initialState.accessToken) {
    initialState.setSessionResolved(true);
    return { status: "skipped" };
  }

  let fetchCurrentUser = dependencies.fetchMe;
  if (!fetchCurrentUser) {
    const { api } = await import("./api");
    fetchCurrentUser = api.fetchMe;
  }

  const readState = getState;

  recoveryInFlight = (async () => {
    try {
      const response = await fetchCurrentUser();
      const latestState = readState();
      if (!latestState.accessToken) {
        latestState.setSessionResolved(true);
        return { status: "cleared" } as const;
      }

      const preferredWorkspaceId = pickPreferredWorkspaceId(
        response.workspaces,
        response.currentWorkspaceId ?? latestState.currentWorkspaceId,
      );
      await latestState.setSession(
        {
          accessToken: latestState.accessToken,
          refreshToken: latestState.refreshToken,
          sessionId: response.session.sessionId ?? latestState.sessionId,
        },
        {
          authMethod: latestState.authMethod,
          currentWorkspaceId: preferredWorkspaceId,
          user: response.user,
          workspaces: response.workspaces,
        },
      );
      latestState.setSessionResolved(true);
      return {
        status: "ready",
        workspaceId: preferredWorkspaceId,
      } as const;
    } catch (error) {
      const latestState = readState();
      latestState.setSessionResolved(true);
      if (!latestState.accessToken) {
        return { status: "cleared" } as const;
      }

      return {
        status: "degraded",
        reason: normalizeSessionError(error),
      } as const;
    } finally {
      recoveryInFlight = null;
    }
  })();

  return recoveryInFlight;
}
