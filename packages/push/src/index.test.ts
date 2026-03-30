import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildExpoPushMessage, isExpoPushToken, sendExpoPushNotification } from "./index";

describe("@flaude/push", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("recognizes Expo push token formats", () => {
    expect(isExpoPushToken("ExponentPushToken[abc123]")).toBe(true);
    expect(isExpoPushToken("ExpoPushToken[abc123]")).toBe(true);
    expect(isExpoPushToken("not-a-token")).toBe(false);
  });

  it("builds a compact Expo payload", () => {
    expect(buildExpoPushMessage({
      body: "Hello",
      title: "Update",
      to: "ExponentPushToken[abc123]",
    })).toEqual({
      body: "Hello",
      data: {},
      priority: "high",
      title: "Update",
      to: "ExponentPushToken[abc123]",
    });
  });

  it("skips unsupported push tokens without calling fetch", async () => {
    const fetchImpl = vi.fn();
    const result = await sendExpoPushNotification(
      {
        body: "Hello",
        title: "Update",
        to: "plain-device-token",
      },
      fetchImpl as never,
    );

    expect(result).toEqual({
      reason: "unsupported_push_token_format",
      requestId: null,
      status: "skipped",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("delivers a push notification through Expo", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      headers: {
        get: (name: string) => (name === "x-request-id" ? "req_123" : null),
      },
      json: async () => ({
        data: [
          {
            id: "ticket_123",
            status: "ok",
          },
        ],
      }),
      ok: true,
      status: 200,
      text: async () => "ok",
    });

    const result = await sendExpoPushNotification(
      {
        body: "Hello",
        data: { route: "/inbox" },
        title: "Update",
        to: "ExponentPushToken[abc123]",
      },
      fetchImpl as never,
    );

    expect(result).toEqual({
      requestId: "ticket_123",
      response: {
        data: [
          {
            id: "ticket_123",
            status: "ok",
          },
        ],
      },
      status: "delivered",
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://exp.host/--/api/v2/push/send",
      expect.objectContaining({
        body: JSON.stringify([
          {
            body: "Hello",
            data: { route: "/inbox" },
            priority: "high",
            title: "Update",
            to: "ExponentPushToken[abc123]",
          },
        ]),
        method: "POST",
      }),
    );
  });

  it("skips permanent Expo token errors", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      headers: {
        get: () => "req_456",
      },
      json: async () => ({
        data: [
          {
            details: { error: "DeviceNotRegistered" },
            id: "ticket_456",
            message: "Device not registered",
            status: "error",
          },
        ],
      }),
      ok: true,
      status: 200,
      text: async () => "ok",
    });

    const result = await sendExpoPushNotification(
      {
        body: "Hello",
        title: "Update",
        to: "ExponentPushToken[abc123]",
      },
      fetchImpl as never,
    );

    expect(result.status).toBe("skipped");
    expect(result).toMatchObject({
      reason: "DeviceNotRegistered",
      requestId: "ticket_456",
    });
  });
});
