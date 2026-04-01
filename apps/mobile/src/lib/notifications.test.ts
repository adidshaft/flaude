import { describe, expect, it } from "vitest";
import {
  describeNotificationPermissionState,
  describeNotificationRegistrationError,
  mapNotificationPlatform,
  normalizeDevicePushToken,
  resolveExpoProjectId,
} from "./notification-device";
import { normalizeNotificationRegistrationState } from "./notification-registration";
import {
  buildNotificationRouteSignature,
  resolveNotificationRoute,
  shouldPresentForegroundNotification,
  shouldNavigateFromNotification,
} from "./notification-routing";

describe("notification routing", () => {
  it("routes job notifications into the terminal screen", () => {
    expect(
      resolveNotificationRoute({
        entityId: "job_123",
        entityType: "job",
        projectId: "project_123",
      }),
    ).toEqual({
      href: "/(tabs)/terminal?jobId=job_123&projectId=project_123",
    });
  });

  it("routes chat session notifications into the chat screen", () => {
    expect(
      resolveNotificationRoute({
        entityId: "chat_123",
        entityType: "chat_session",
        projectId: "project_123",
      }),
    ).toEqual({
      href: "/(tabs)/chat?chatSessionId=chat_123&projectId=project_123",
    });
  });

  it("routes terminal-session notifications into the terminal tab context", () => {
    expect(
      resolveNotificationRoute({
        entityId: "terminal_123",
        entityType: "terminal_session",
        projectId: "project_123",
      }),
    ).toEqual({
      href: "/(tabs)/terminal?terminalSessionId=terminal_123&projectId=project_123",
    });
  });

  it("supports direct paths and fallback screens", () => {
    expect(resolveNotificationRoute({ path: "project/abc" })).toEqual({ href: "/project/abc" });
    expect(resolveNotificationRoute({ screen: "usage" })).toEqual({ href: "/(tabs)/usage" });
    expect(
      resolveNotificationRoute({ entityId: "notification_1", entityType: "notification" }),
    ).toEqual({
      href: "/(tabs)/inbox?notificationId=notification_1",
    });
  });

  it("prefers exact paths and supports project and inbox fallbacks", () => {
    expect(
      resolveNotificationRoute({
        jobId: "job_123",
        path: "/(tabs)/runs?jobId=job_999&projectId=project_999",
      }),
    ).toEqual({
      href: "/(tabs)/terminal?jobId=job_999&projectId=project_999",
    });
    expect(resolveNotificationRoute({ projectId: "project_123" })).toEqual({
      href: "/project/project_123",
    });
    expect(resolveNotificationRoute({ notificationId: "notification_42" })).toEqual({
      href: "/(tabs)/inbox?notificationId=notification_42",
    });
  });

  it("drops sensitive query params from direct notification paths", () => {
    expect(
      resolveNotificationRoute({
        path: "/project/demo?accessToken=secret&_vercel_share=abc123&notificationId=42",
      }),
    ).toEqual({
      href: "/project/demo?notificationId=42",
    });
    expect(resolveNotificationRoute({ path: "https://example.com/private" })).toBeNull();
  });

  it("suppresses duplicate notification navigation and no-ops on the active route", () => {
    const route = resolveNotificationRoute({ entityId: "job_123", entityType: "job" });
    expect(route).toEqual({
      href: "/(tabs)/terminal?jobId=job_123",
    });
    const signature = buildNotificationRouteSignature(
      { entityId: "job_123", entityType: "job" },
      route!,
    );

    expect(
      shouldNavigateFromNotification({
        currentHref: "/(tabs)/chat",
        nextHref: route!.href,
        previous: null,
        signature,
      }),
    ).toBe(true);

    expect(
      shouldNavigateFromNotification({
        currentHref: "/(tabs)/chat",
        nextHref: route!.href,
        now: 1_000,
        previous: { at: 500, signature },
        signature,
      }),
    ).toBe(false);

    expect(
      shouldNavigateFromNotification({
        currentHref: route!.href,
        nextHref: route!.href,
        previous: null,
        signature,
      }),
    ).toBe(false);
  });

  it("suppresses foreground banners when the app is already on the target route", () => {
    expect(
      shouldPresentForegroundNotification({
        currentHref: "/(tabs)/terminal?jobId=job_123",
        data: { entityId: "job_123", entityType: "job" },
        previous: null,
      }),
    ).toBe(false);

    expect(
      shouldPresentForegroundNotification({
        currentHref: "/(tabs)/chat",
        data: { entityId: "job_123", entityType: "job" },
        previous: null,
      }),
    ).toBe(true);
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
      describeNotificationRegistrationError(
        new Error("Error encountered while fetching Expo token: network timeout."),
      ),
    ).toEqual({
      message:
        "Expo push token fetch failed over the network. Retry when this device is back online.",
      status: "failed",
    });
  });

  it("turns simulator-only Expo push token failures into device guidance", () => {
    expect(
      describeNotificationRegistrationError(
        new Error("Must use physical device for Push Notifications."),
      ),
    ).toEqual({
      message:
        "Expo push tokens only resolve on a physical device. Re-run registration from a real iPhone or Android phone.",
      status: "unavailable",
    });
  });

  it("turns APNs or FCM credential failures into release-channel guidance", () => {
    expect(
      describeNotificationRegistrationError(
        new Error("APNs credentials are invalid for this build."),
      ),
    ).toEqual({
      message:
        "Push credentials were rejected for this build. Verify the APNs or FCM setup for the current Expo release channel, then retry.",
      status: "failed",
    });
  });

  it("turns denied permission snapshots into explicit mobile copy", () => {
    expect(describeNotificationPermissionState({ canAskAgain: false, status: "denied" })).toEqual({
      message:
        "Notifications are off for this device. Re-enable them in the system settings, then retry registration.",
      status: "permission_denied",
    });
  });
});

describe("notification registration truth", () => {
  it("marks locally registered devices as mismatched when the backend row disappears", () => {
    expect(
      normalizeNotificationRegistrationState({
        currentDevice: null,
        localState: {
          message: "Expo push token registered with the workspace control plane.",
          status: "registered",
          tokenHint: "Expo12...cdef",
          updatedAt: "2026-03-31T10:00:00.000Z",
        },
      }),
    ).toEqual({
      message:
        "This phone believes it is registered, but the backend no longer has an active device row for it. Re-register to restore delivery.",
      status: "mismatch",
      tokenHint: "Expo12...cdef",
      updatedAt: "2026-03-31T10:00:00.000Z",
    });
  });

  it("surfaces provider-side revocation explicitly and keeps the token hint", () => {
    expect(
      normalizeNotificationRegistrationState({
        currentDevice: {
          appVersion: "1.0.0",
          deviceId: "device_1",
          id: "notif_device_1",
          locale: "en-IN",
          platform: "ios",
          pushTokenHint: "Expo12...cdef",
          revokedAt: "2026-03-31T11:00:00.000Z",
          updatedAt: "2026-03-31T11:00:00.000Z",
          workspaceId: "workspace_1",
        },
        localState: {
          message: "Expo push token registered with the workspace control plane.",
          status: "registered",
          tokenHint: "Expo12...cdef",
          updatedAt: "2026-03-31T10:00:00.000Z",
        },
      }),
    ).toEqual({
      message:
        "This device token was revoked after the push provider marked it unusable. Re-register to resume alerts.",
      status: "revoked",
      tokenHint: "Expo12...cdef",
      updatedAt: "2026-03-31T11:00:00.000Z",
    });
  });

  it("trusts the backend device row when local state is still cold", () => {
    expect(
      normalizeNotificationRegistrationState({
        currentDevice: {
          appVersion: "1.0.0",
          deviceId: "device_1",
          id: "notif_device_1",
          locale: "en-IN",
          platform: "android",
          pushTokenHint: "Expo12...cdef",
          revokedAt: null,
          updatedAt: "2026-03-31T12:00:00.000Z",
          workspaceId: "workspace_1",
        },
        localState: {
          message: null,
          status: "idle",
          tokenHint: null,
          updatedAt: null,
        },
      }),
    ).toEqual({
      message:
        "This phone is registered for push delivery. Reopen from a delivered alert to jump back into the active workspace context.",
      status: "registered",
      tokenHint: "Expo12...cdef",
      updatedAt: "2026-03-31T12:00:00.000Z",
    });
  });

  it("surfaces token mismatch when the backend row lags a newly fetched Expo token", () => {
    expect(
      normalizeNotificationRegistrationState({
        currentDevice: {
          appVersion: "1.0.0",
          deviceId: "device_1",
          id: "notif_device_1",
          locale: "en-IN",
          platform: "android",
          pushTokenHint: "Expo12...cdef",
          revokedAt: null,
          updatedAt: "2026-03-31T12:05:00.000Z",
          workspaceId: "workspace_1",
        },
        localState: {
          message: "Expo push token registered with the workspace control plane.",
          status: "registered",
          tokenHint: "Expo98...zzzz",
          updatedAt: "2026-03-31T12:04:00.000Z",
        },
      }),
    ).toEqual({
      message:
        "This phone fetched a different Expo token than the backend device row currently shows. Retry registration to re-pin delivery cleanly.",
      status: "mismatch",
      tokenHint: "Expo12...cdef",
      updatedAt: "2026-03-31T12:05:00.000Z",
    });
  });

  it("keeps delivery trust explicit when a refresh fails but the backend row still exists", () => {
    expect(
      normalizeNotificationRegistrationState({
        currentDevice: {
          appVersion: "1.0.0",
          deviceId: "device_1",
          id: "notif_device_1",
          locale: "en-IN",
          platform: "android",
          pushTokenHint: "Expo12...cdef",
          revokedAt: null,
          updatedAt: "2026-03-31T12:05:00.000Z",
          workspaceId: "workspace_1",
        },
        localState: {
          message:
            "Expo push token fetch failed over the network. Retry when this device is back online.",
          status: "failed",
          tokenHint: null,
          updatedAt: "2026-03-31T12:04:00.000Z",
        },
      }),
    ).toEqual({
      message:
        "The last refresh failed locally, but the backend still has an active device row for this phone. Delivery can continue while you retry.",
      status: "registered",
      tokenHint: "Expo12...cdef",
      updatedAt: "2026-03-31T12:05:00.000Z",
    });
  });
});
