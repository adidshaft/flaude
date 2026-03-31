import type { NotificationRegistrationState } from "../state/session";

export type NotificationPermissionSnapshot = {
  canAskAgain?: boolean | null;
  status?: string | null;
};

export type NotificationDeviceRecord = {
  appVersion: string | null;
  deviceId: string;
  id: string;
  locale: string | null;
  platform: string;
  pushTokenHint: string;
  revokedAt: string | null;
  updatedAt: string;
  workspaceId: string | null;
} | null;

function latestTimestamp(...values: Array<string | null | undefined>) {
  return [...values]
    .filter((value): value is string => typeof value === "string" && value.length > 0)
    .sort()
    .at(-1) ?? null;
}

export function describeNotificationPermissionDenied(permission: NotificationPermissionSnapshot) {
  if (permission.canAskAgain === false) {
    return "Notifications are off for this device. Re-enable them in the system settings, then retry registration.";
  }

  return "Notification permission was not granted on this device.";
}

export function normalizeNotificationRegistrationState(input: {
  currentDevice: NotificationDeviceRecord;
  localState: NotificationRegistrationState;
}) {
  const { currentDevice, localState } = input;

  if (currentDevice?.revokedAt) {
    return {
      message:
        "This device token was revoked after the push provider marked it unusable. Re-register to resume alerts.",
      status: "revoked" as const,
      tokenHint: currentDevice.pushTokenHint,
      updatedAt: latestTimestamp(currentDevice.revokedAt, currentDevice.updatedAt, localState.updatedAt),
    };
  }

  if (localState.status === "registered" && !currentDevice) {
    return {
      message:
        "This phone believes it is registered, but the backend no longer has an active device row for it. Re-register to restore delivery.",
      status: "mismatch" as const,
      tokenHint: localState.tokenHint,
      updatedAt: localState.updatedAt,
    };
  }

  if (!currentDevice) {
    return localState;
  }

  if (
    localState.tokenHint &&
    currentDevice.pushTokenHint &&
    localState.tokenHint !== currentDevice.pushTokenHint &&
    (localState.status === "registered" || localState.status === "syncing")
  ) {
    return {
      message:
        "This phone fetched a different Expo token than the backend device row currently shows. Retry registration to re-pin delivery cleanly.",
      status: "mismatch" as const,
      tokenHint: currentDevice.pushTokenHint,
      updatedAt: latestTimestamp(currentDevice.updatedAt, localState.updatedAt),
    };
  }

  if (localState.status === "permission_denied" || localState.status === "unsupported") {
    return {
      ...localState,
      tokenHint: currentDevice.pushTokenHint,
      updatedAt: latestTimestamp(currentDevice.updatedAt, localState.updatedAt),
    };
  }

  if (localState.status === "syncing") {
    return {
      ...localState,
      tokenHint: currentDevice.pushTokenHint,
      updatedAt: latestTimestamp(currentDevice.updatedAt, localState.updatedAt),
    };
  }

  if (localState.status === "failed" || localState.status === "unavailable") {
    return {
      message:
        "The last refresh failed locally, but the backend still has an active device row for this phone. Delivery can continue while you retry.",
      status: "registered" as const,
      tokenHint: currentDevice.pushTokenHint,
      updatedAt: latestTimestamp(currentDevice.updatedAt, localState.updatedAt),
    };
  }

  return {
    message:
      localState.message ??
      "This phone is registered for push delivery. Reopen from a delivered alert to jump back into the active workspace context.",
    status: "registered" as const,
    tokenHint: currentDevice.pushTokenHint,
    updatedAt: latestTimestamp(currentDevice.updatedAt, localState.updatedAt),
  };
}
