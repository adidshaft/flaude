import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { AuthMethod } from "../lib/auth";

const IS_DEV = typeof __DEV__ !== "undefined" && __DEV__;

type Tokens = {
  accessToken: string | null;
  refreshToken: string | null;
  sessionId: string | null;
};

function isTokenValue(value: unknown): value is string | null {
  return typeof value === "string" || value === null;
}

function isStoredTokens(value: unknown): value is Tokens {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<Tokens>;
  return isTokenValue(candidate.accessToken) && isTokenValue(candidate.refreshToken) && isTokenValue(candidate.sessionId);
}

function clearSessionFields() {
  return {
    accessToken: null,
    availableWorkspaces: [] as WorkspaceSummary[],
    authMethod: null as AuthMethod | null,
    currentWorkspaceId: null as string | null,
    refreshToken: null,
    sessionNotice: null,
    sessionId: null,
    user: null as SessionState["user"],
  };
}

export type WorkspaceSummary = {
  id: string;
  name: string;
  status: string;
};

export type NotificationRegistrationState = {
  message: string | null;
  status:
    | "idle"
    | "syncing"
    | "registered"
    | "revoked"
    | "mismatch"
    | "permission_denied"
    | "unsupported"
    | "unavailable"
    | "failed";
  tokenHint: string | null;
  updatedAt: string | null;
};

type SessionState = {
  accessToken: string | null;
  apiBaseUrl: string;
  currentWorkspaceId: string | null;
  deviceId: string;
  hasHydrated: boolean;
  hasResolvedSession: boolean;
  availableWorkspaces: WorkspaceSummary[];
  notificationRegistration: NotificationRegistrationState;
  notificationRegistrationSyncNonce: number;
  refreshToken: string | null;
  authMethod: AuthMethod | null;
  sessionNotice: string | null;
  sessionId: string | null;
  user: {
    email: string;
    id: string;
    name: string;
    role: string;
  } | null;
  bootstrap: () => Promise<void>;
  clearSession: (reason?: string | null) => Promise<void>;
  requestNotificationRegistrationSync: () => void;
  setApiBaseUrl: (value: string) => void;
  setCurrentWorkspaceId: (value: string | null) => void;
  setHydrated: (value: boolean) => void;
  setNotificationRegistration: (value: Partial<NotificationRegistrationState>) => void;
  setAuthMethod: (value: AuthMethod | null) => void;
  setSessionResolved: (value: boolean) => void;
  setSession: (
    tokens: Tokens,
    extras: {
      currentWorkspaceId?: string | null;
      authMethod?: AuthMethod | null;
      user?: SessionState["user"];
      workspaces?: WorkspaceSummary[];
    },
  ) => Promise<void>;
  setSessionNotice: (value: string | null) => void;
  setUser: (value: SessionState["user"]) => void;
};

const TOKENS_KEY = "flaude.tokens";
const DEFAULT_API_BASE_URL = "http://127.0.0.1:3000";

function createDeviceId() {
  return `device_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export const useSessionStore = create<SessionState>()(
  persist(
    (set, get) => ({
      accessToken: null,
      apiBaseUrl: DEFAULT_API_BASE_URL,
      currentWorkspaceId: null,
      deviceId: createDeviceId(),
      hasHydrated: false,
      hasResolvedSession: false,
      availableWorkspaces: [],
      notificationRegistration: {
        message: null,
        status: "idle",
        tokenHint: null,
        updatedAt: null,
      },
      notificationRegistrationSyncNonce: 0,
      refreshToken: null,
      authMethod: null,
      sessionNotice: null,
      sessionId: null,
      user: null,
      bootstrap: async () => {
        let restoredTokens: Tokens | null = null;
        try {
          const tokensJson = await SecureStore.getItemAsync(TOKENS_KEY);
          if (tokensJson) {
            const parsedTokens = JSON.parse(tokensJson) as unknown;
            if (isStoredTokens(parsedTokens) && parsedTokens.accessToken) {
              restoredTokens = parsedTokens;
              set({
                accessToken: parsedTokens.accessToken,
                refreshToken: parsedTokens.refreshToken,
                sessionId: parsedTokens.sessionId,
              });
            } else {
              await SecureStore.deleteItemAsync(TOKENS_KEY).catch(() => undefined);
              set(clearSessionFields());
            }
          }
        } catch {
          await SecureStore.deleteItemAsync(TOKENS_KEY).catch(() => undefined);
          set(clearSessionFields());
        }

        const nextState: Partial<SessionState> = {
          hasHydrated: true,
          hasResolvedSession: !restoredTokens?.accessToken,
          sessionNotice: null,
        };

        if (IS_DEV) {
          nextState.apiBaseUrl = DEFAULT_API_BASE_URL;
        }

        set(nextState);
      },
      clearSession: async (reason = null) => {
        await SecureStore.deleteItemAsync(TOKENS_KEY);
        set({
          ...clearSessionFields(),
          hasResolvedSession: true,
          notificationRegistration: {
            message: null,
            status: "idle",
            tokenHint: null,
            updatedAt: new Date().toISOString(),
          },
          notificationRegistrationSyncNonce: 0,
          sessionNotice: reason,
        });
      },
      requestNotificationRegistrationSync: () =>
        set((state) => ({
          notificationRegistrationSyncNonce: state.notificationRegistrationSyncNonce + 1,
        })),
      setApiBaseUrl: (value) => set({ apiBaseUrl: value.trim() }),
      setAuthMethod: (value) => set({ authMethod: value }),
      setCurrentWorkspaceId: (value) => set({ currentWorkspaceId: value }),
      setHydrated: (value) => set({ hasHydrated: value }),
      setSessionResolved: (value) => set({ hasResolvedSession: value }),
      setSessionNotice: (value) => set({ sessionNotice: value }),
      setNotificationRegistration: (value) =>
        set((state) => {
          const nextRegistration = {
            ...state.notificationRegistration,
            ...value,
            updatedAt: value.updatedAt ?? state.notificationRegistration.updatedAt ?? new Date().toISOString(),
          };

          if (
            nextRegistration.message === state.notificationRegistration.message &&
            nextRegistration.status === state.notificationRegistration.status &&
            nextRegistration.tokenHint === state.notificationRegistration.tokenHint &&
            nextRegistration.updatedAt === state.notificationRegistration.updatedAt
          ) {
            return state;
          }

          return {
            notificationRegistration: nextRegistration,
          };
        }),
      setSession: async (tokens, extras) => {
        await SecureStore.setItemAsync(TOKENS_KEY, JSON.stringify(tokens));
        set({
          accessToken: tokens.accessToken,
          availableWorkspaces: extras.workspaces ?? get().availableWorkspaces,
          authMethod: extras.authMethod ?? get().authMethod,
          currentWorkspaceId: extras.currentWorkspaceId ?? get().currentWorkspaceId,
          hasResolvedSession: true,
          refreshToken: tokens.refreshToken,
          sessionNotice: null,
          sessionId: tokens.sessionId,
          user: extras.user ?? get().user,
        });
      },
      setUser: (value) => set({ user: value }),
    }),
    {
      name: "flaude.session",
      partialize: (state) => ({
        apiBaseUrl: state.apiBaseUrl,
        authMethod: state.authMethod,
        currentWorkspaceId: state.currentWorkspaceId,
        deviceId: state.deviceId,
        user: state.user,
      }),
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
