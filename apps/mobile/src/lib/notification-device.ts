import { describeNotificationPermissionDenied, type NotificationPermissionSnapshot } from "./notification-registration";

export function mapNotificationPlatform(platformOs: string) {
  if (platformOs === "ios" || platformOs === "android" || platformOs === "web") {
    return platformOs;
  }
  return null;
}

export function normalizeDevicePushToken(token: { data?: unknown } | null | undefined) {
  return typeof token?.data === "string" && token.data.trim().length > 0 ? token.data.trim() : null;
}

export function buildTokenHint(token: string) {
  return `${token.slice(0, 6)}...${token.slice(-4)}`;
}

export function resolveExpoProjectId() {
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  return typeof projectId === "string" && projectId.trim().length > 0 ? projectId.trim() : undefined;
}

export function describeNotificationPermissionState(permission: NotificationPermissionSnapshot) {
  const status = typeof permission.status === "string" ? permission.status.toLowerCase() : "undetermined";
  if (status === "granted") {
    return null;
  }

  return {
    message: describeNotificationPermissionDenied(permission),
    status: "permission_denied" as const,
  };
}

export function describeNotificationRegistrationError(error: unknown) {
  const message =
    error instanceof Error ? error.message : "Notification registration failed in this environment.";
  const normalized = message.toLowerCase();

  if (
    normalized.includes("physical device") ||
    normalized.includes("simulator") ||
    normalized.includes("device is not supported")
  ) {
    return {
      message: "Expo push tokens only resolve on a physical device. Re-run registration from a real iPhone or Android phone.",
      status: "unavailable" as const,
    };
  }

  if (normalized.includes("projectid")) {
    return {
      message:
        "Expo push setup is incomplete. Add EXPO_PUBLIC_EAS_PROJECT_ID or app config extra.eas.projectId before registering this device.",
      status: "unavailable" as const,
    };
  }

  if (normalized.includes("network") || normalized.includes("offline")) {
    return {
      message: "Expo push token fetch failed over the network. Retry when this device is back online.",
      status: "failed" as const,
    };
  }

  if (
    normalized.includes("apns") ||
    normalized.includes("fcm") ||
    normalized.includes("mismatchsenderid") ||
    normalized.includes("invalidcredentials")
  ) {
    return {
      message:
        "Push credentials were rejected for this build. Verify the APNs or FCM setup for the current Expo release channel, then retry.",
      status: "failed" as const,
    };
  }

  if (normalized.includes("denied") || normalized.includes("permission")) {
    return {
      message: "Notifications are not available until this device grants permission.",
      status: "permission_denied" as const,
    };
  }

  return {
    message,
    status: "failed" as const,
  };
}
