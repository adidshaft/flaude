import { describe, expect, it } from "vitest";
import { mapNotificationPlatform, normalizeDevicePushToken } from "./notification-device";
import { resolveNotificationRoute } from "./notification-routing";

describe("notification routing", () => {
  it("routes job notifications into the runs screen", () => {
    expect(resolveNotificationRoute({ entityId: "job_123", entityType: "job" })).toEqual({
      href: "/(tabs)/runs?jobId=job_123",
    });
  });

  it("routes chat session notifications into the chat screen", () => {
    expect(resolveNotificationRoute({ entityId: "chat_123", entityType: "chat_session" })).toEqual({
      href: "/(tabs)/chat?chatSessionId=chat_123",
    });
  });

  it("supports direct paths and fallback screens", () => {
    expect(resolveNotificationRoute({ path: "project/abc" })).toEqual({ href: "/project/abc" });
    expect(resolveNotificationRoute({ screen: "usage" })).toEqual({ href: "/(tabs)/usage" });
    expect(resolveNotificationRoute({ entityId: "notification_1", entityType: "notification" })).toEqual({
      href: "/(tabs)/inbox?notificationId=notification_1",
    });
  });
});

describe("notification helpers", () => {
  it("maps supported platforms for backend registration", () => {
    expect(mapNotificationPlatform("ios")).toBe("ios");
    expect(mapNotificationPlatform("android")).toBe("android");
    expect(mapNotificationPlatform("web")).toBe("web");
    expect(mapNotificationPlatform("macos")).toBeNull();
  });

  it("normalizes native push token payloads", () => {
    expect(normalizeDevicePushToken({ data: "token_123" })).toBe("token_123");
    expect(normalizeDevicePushToken({ data: "   " })).toBeNull();
    expect(normalizeDevicePushToken(null)).toBeNull();
  });
});
