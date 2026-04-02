import { beforeEach, describe, expect, it, vi } from "vitest";

const secureStoreState = {
  deleteItemAsync: vi.fn(),
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
};

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(),
    removeItem: vi.fn(),
    setItem: vi.fn(),
  },
}));

vi.mock("expo-secure-store", () => ({
  default: secureStoreState,
  deleteItemAsync: secureStoreState.deleteItemAsync,
  getItemAsync: secureStoreState.getItemAsync,
  setItemAsync: secureStoreState.setItemAsync,
}));

describe("session store bootstrap", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    secureStoreState.deleteItemAsync.mockResolvedValue(undefined);
    secureStoreState.getItemAsync.mockResolvedValue(null);
    secureStoreState.setItemAsync.mockResolvedValue(undefined);

    const { useSessionStore } = await import("./session");
    useSessionStore.setState({
      accessToken: null,
      availableWorkspaces: [],
      authMethod: null,
      currentWorkspaceId: null,
      hasHydrated: false,
      hasResolvedSession: false,
      notificationRegistration: {
        message: null,
        status: "idle",
        tokenHint: null,
        updatedAt: null,
      },
      notificationRegistrationSyncNonce: 0,
      refreshToken: null,
      sessionId: null,
      sessionNotice: null,
      user: null,
    });
  });

  it("clears corrupted stored tokens instead of crashing startup", async () => {
    secureStoreState.getItemAsync.mockResolvedValueOnce("{not-json");
    const { useSessionStore } = await import("./session");

    await expect(useSessionStore.getState().bootstrap()).resolves.toBeUndefined();

    expect(secureStoreState.deleteItemAsync).toHaveBeenCalledWith("flaude.tokens");
    expect(useSessionStore.getState()).toMatchObject({
      accessToken: null,
      availableWorkspaces: [],
      authMethod: null,
      currentWorkspaceId: null,
      hasHydrated: true,
      hasResolvedSession: true,
      refreshToken: null,
      sessionId: null,
      sessionNotice: null,
      user: null,
    });
  });

  it("restores valid stored tokens and keeps the session unresolved until refresh completes", async () => {
    secureStoreState.getItemAsync.mockResolvedValueOnce(
      JSON.stringify({
        accessToken: "access_1",
        refreshToken: "refresh_1",
        sessionId: "session_1",
      }),
    );
    const { useSessionStore } = await import("./session");

    await expect(useSessionStore.getState().bootstrap()).resolves.toBeUndefined();

    expect(secureStoreState.deleteItemAsync).not.toHaveBeenCalled();
    expect(useSessionStore.getState()).toMatchObject({
      accessToken: "access_1",
      hasHydrated: true,
      hasResolvedSession: false,
      refreshToken: "refresh_1",
      sessionId: "session_1",
    });
  });
});
