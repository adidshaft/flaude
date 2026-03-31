import { describe, expect, it } from "vitest";
import {
  describeNotificationRegistrationError,
  mapNotificationPlatform,
  normalizeDevicePushToken,
  resolveExpoProjectId,
} from "./notification-device";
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

  it("prefers exact paths and supports project and inbox fallbacks", () => {
    expect(resolveNotificationRoute({ jobId: "job_123", path: "/(tabs)/runs?jobId=job_999" })).toEqual({
      href: "/(tabs)/runs?jobId=job_999",
    });
    expect(resolveNotificationRoute({ projectId: "project_123" })).toEqual({
      href: "/project/project_123",
    });
    expect(resolveNotificationRoute({ notificationId: "notification_42" })).toEqual({
      href: "/(tabs)/inbox?notificationId=notification_42",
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

  it("resolves the Expo project id from the public environment", () => {
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID = "project-123";
    expect(resolveExpoProjectId()).toBe("project-123");
    delete process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
    expect(resolveExpoProjectId()).toBeUndefined();
  });

  it("turns missing Expo project id errors into actionable registration copy", () => {
    expect(describeNotificationRegistrationError(new Error('No "projectId" found.'))).toEqual({
      message:
        "Expo push setup is incomplete. Add EXPO_PUBLIC_EAS_PROJECT_ID or app config extra.eas.projectId before registering this device.",
      status: "unavailable",
    });
  });

  it("turns Expo token network failures into retryable copy", () => {
    expect(
      describeNotificationRegistrationError(new Error("Error encountered while fetching Expo token: network timeout.")),
    ).toEqual({
      message: "Expo push token fetch failed over the network. Retry when this device is back online.",
      status: "failed",
    });
  });
});
