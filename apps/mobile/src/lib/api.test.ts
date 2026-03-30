import { beforeEach, describe, expect, it, vi } from "vitest";

const sessionState = {
  accessToken: "access-token",
  apiBaseUrl: "https://api.example",
  clearSession: vi.fn(),
  currentWorkspaceId: "workspace_1",
  deviceId: "device_1",
  refreshToken: "refresh-token",
  setSession: vi.fn(),
};

vi.mock("../state/session", () => ({
  useSessionStore: {
    getState: () => sessionState,
  },
}));

describe("mobile api delivery history", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("fetches delivery history for the selected workspace", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      json: async () => ({
        currentDeviceDeliveries: [
          {
            attempts: [],
            delivery: {
              attemptCount: 1,
              createdAt: "2026-03-30T00:00:00.000Z",
              deliveredAt: null,
              deviceId: "device_1",
              id: "delivery_1",
              lastAttemptAt: "2026-03-30T00:00:01.000Z",
              lastError: null,
              lastResponse: {},
              notificationId: "notification_1",
              skippedAt: "2026-03-30T00:00:02.000Z",
              status: "skipped",
              updatedAt: "2026-03-30T00:00:02.000Z",
              userId: "user_1",
              workspaceId: "workspace_1",
            },
            device: {
              appVersion: "1.0.0",
              createdAt: "2026-03-30T00:00:00.000Z",
              deviceId: "device_1",
              id: "device_row_1",
              lastSeenAt: "2026-03-30T00:00:00.000Z",
              locale: "en-US",
              platform: "android",
              pushTokenHint: "token...1234",
              revokedAt: null,
              updatedAt: "2026-03-30T00:00:00.000Z",
              userId: "user_1",
              workspaceId: "workspace_1",
            },
            notification: {
              body: "Build finished.",
              createdAt: "2026-03-30T00:00:00.000Z",
              entityId: "job_1",
              entityType: "job",
              id: "notification_1",
              kind: "job",
              payload: {},
              readAt: null,
              title: "Build complete",
              userId: "user_1",
              workspaceId: "workspace_1",
            },
          },
        ],
        workspaceDeliveries: [],
      }),
      ok: true,
      status: 200,
    });

    vi.stubGlobal("fetch", fetchImpl as never);
    const { api } = await import("./api");

    const result = await api.fetchNotificationDeliveries("workspace_1", 7);

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.example/v1/notification-deliveries?workspaceId=workspace_1&limit=7",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
          "Content-Type": "application/json",
        }),
      }),
    );
    expect(result.currentDeviceDeliveries[0]?.delivery.status).toBe("skipped");
  });
});
