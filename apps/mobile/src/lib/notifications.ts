import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { router, useGlobalSearchParams, usePathname } from "expo-router";
import { AppState, Platform } from "react-native";
import { api } from "./api";
import {
  buildTokenHint,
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
  type NotificationData,
} from "./notification-routing";
import { useSessionStore } from "../state/session";

export function useNotificationDeepLinks() {
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  const lastHandledNotificationRef = useRef<{ at: number; signature: string } | null>(null);

  const currentHref = buildCurrentRouteHref(pathname, params);

  useEffect(() => {
    try {
      Notifications.setNotificationHandler({
        handleNotification: async (notification) => {
          const data = notification.request.content.data as NotificationData;
          const shouldPresent = shouldPresentForegroundNotification({
            currentHref,
            data,
            previous: lastHandledNotificationRef.current,
          });

          return {
            shouldPlaySound: false,
            shouldSetBadge: false,
            shouldShowBanner: shouldPresent,
            shouldShowList: shouldPresent,
          };
        },
      });
    } catch {
      return;
    }

    const routeFromResponse = async (response: Notifications.NotificationResponse | null, options?: { clearAfter?: boolean }) => {
      const data = response?.notification.request.content.data as NotificationData;
      const route = resolveNotificationRoute(data);
      if (!route) {
        if (options?.clearAfter) {
          await Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
        }
        return;
      }

      const signature = buildNotificationRouteSignature(data, route);
      if (
        !shouldNavigateFromNotification({
          currentHref,
          nextHref: route.href,
          previous: lastHandledNotificationRef.current,
          signature,
        })
      ) {
        if (options?.clearAfter) {
          await Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
        }
        return;
      }

      lastHandledNotificationRef.current = {
        at: Date.now(),
        signature,
      };
      void invalidateNotificationTargets(queryClient, data);

      router.push(route.href as never);
      if (options?.clearAfter) {
        await Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
      }
    };

    const responseSubscription = Notifications.addNotificationResponseReceivedListener((response) => {
      void routeFromResponse(response);
    });

    void Notifications.getLastNotificationResponseAsync().then((response) => {
      void routeFromResponse(response, { clearAfter: true });
    });

    return () => {
      responseSubscription.remove();
    };
  }, [currentHref, queryClient]);
}

export function useNotificationRegistration({ enabled = true }: { enabled?: boolean } = {}) {
  const queryClient = useQueryClient();
  const accessToken = useSessionStore((state) => state.accessToken);
  const currentWorkspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const notificationRegistrationSyncNonce = useSessionStore((state) => state.notificationRegistrationSyncNonce);
  const setNotificationRegistration = useSessionStore((state) => state.setNotificationRegistration);
  const [foregroundSyncTick, setForegroundSyncTick] = useState(0);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        setForegroundSyncTick((current) => current + 1);
      }
    });

    return () => {
      subscription.remove();
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    if (!accessToken) {
      setNotificationRegistration({
        message: null,
        status: "idle",
        tokenHint: null,
      });
      return;
    }

    const platform = mapNotificationPlatform(Platform.OS);
    if (!platform) {
      setNotificationRegistration({
        message: "Push registration is unavailable on this platform.",
        status: "unsupported",
        tokenHint: null,
      });
      return;
    }

    let cancelled = false;

    const sync = async () => {
      setNotificationRegistration({
        message: "Syncing notification device registration.",
        status: "syncing",
      });

      try {
        if (platform === "android") {
          await Notifications.setNotificationChannelAsync("default", {
            importance: Notifications.AndroidImportance.DEFAULT,
            name: "default",
          });
        }

        let permission = await Notifications.getPermissionsAsync();
        if (permission.status !== "granted") {
          permission = await Notifications.requestPermissionsAsync();
        }

        if (cancelled) {
          return;
        }

        const permissionState = describeNotificationPermissionState(permission);
        if (permissionState) {
          setNotificationRegistration({
            message: permissionState.message,
            status: permissionState.status,
            tokenHint: null,
          });
          return;
        }

        const expoProjectId = resolveExpoProjectId();
        const pushToken = normalizeDevicePushToken(
          await Notifications.getExpoPushTokenAsync(expoProjectId ? { projectId: expoProjectId } : undefined),
        );
        if (!pushToken) {
          setNotificationRegistration({
            message: "This environment did not return a usable Expo push token.",
            status: "unavailable",
            tokenHint: null,
          });
          return;
        }

        await api.registerNotificationDevice({
          locale: Intl.DateTimeFormat().resolvedOptions().locale,
          platform,
          pushToken,
          workspaceId: currentWorkspaceId,
        });
        await queryClient.invalidateQueries({ queryKey: ["notificationDevices"] });

        if (cancelled) {
          return;
        }

        const normalizedState = normalizeNotificationRegistrationState({
          currentDevice: {
            appVersion: null,
            deviceId: useSessionStore.getState().deviceId,
            id: "current_device",
            locale: Intl.DateTimeFormat().resolvedOptions().locale,
            platform,
            pushTokenHint: buildTokenHint(pushToken),
            revokedAt: null,
            updatedAt: new Date().toISOString(),
            workspaceId: currentWorkspaceId ?? null,
          },
          localState: useSessionStore.getState().notificationRegistration,
        });
        setNotificationRegistration({
          message:
            normalizedState.message ??
            "Expo push token registered with the workspace control plane.",
          status: normalizedState.status,
          tokenHint: normalizedState.tokenHint ?? buildTokenHint(pushToken),
        });
      } catch (error) {
        if (cancelled) {
          return;
        }

        const registrationError = describeNotificationRegistrationError(error);
        setNotificationRegistration({
          message: registrationError.message,
          status: registrationError.status,
          tokenHint: null,
        });
      }
    };

    void sync();

    return () => {
      cancelled = true;
    };
  }, [
    accessToken,
    currentWorkspaceId,
    enabled,
    foregroundSyncTick,
    notificationRegistrationSyncNonce,
    queryClient,
    setNotificationRegistration,
  ]);
}

async function invalidateNotificationTargets(queryClient: ReturnType<typeof useQueryClient>, data: NotificationData) {
  const workspaceId = typeof data?.workspaceId === "string" ? data.workspaceId : null;
  const jobId =
    typeof data?.jobId === "string"
      ? data.jobId
      : data?.entityType === "job" && typeof data?.entityId === "string"
        ? data.entityId
        : null;
  const chatSessionId =
    typeof data?.chatSessionId === "string"
      ? data.chatSessionId
      : data?.entityType === "chat_session" && typeof data?.entityId === "string"
        ? data.entityId
        : null;
  const projectId = typeof data?.projectId === "string" ? data.projectId : null;

  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["notifications", workspaceId] }),
    workspaceId ? queryClient.invalidateQueries({ queryKey: ["overview", workspaceId] }) : Promise.resolve(),
    workspaceId ? queryClient.invalidateQueries({ queryKey: ["usage", workspaceId] }) : Promise.resolve(),
    jobId ? queryClient.invalidateQueries({ queryKey: ["job", jobId] }) : Promise.resolve(),
    jobId ? queryClient.invalidateQueries({ queryKey: ["job-events", jobId] }) : Promise.resolve(),
    workspaceId ? queryClient.invalidateQueries({ queryKey: ["jobs", workspaceId] }) : Promise.resolve(),
    chatSessionId ? queryClient.invalidateQueries({ queryKey: ["chatSession", chatSessionId] }) : Promise.resolve(),
    projectId ? queryClient.invalidateQueries({ queryKey: ["project", projectId] }) : Promise.resolve(),
  ]);
}

function buildCurrentRouteHref(pathname: string, params: Record<string, string | string[] | undefined>) {
  const entries = Object.entries(params).flatMap(([key, value]) =>
    Array.isArray(value)
      ? value.map((item) => [key, item] as const)
      : typeof value === "string"
        ? ([[key, value]] as const)
        : [],
  );
  if (entries.length === 0) {
    return pathname;
  }

  const searchParams = new URLSearchParams();
  entries
    .sort(([left], [right]) => left.localeCompare(right))
    .forEach(([key, value]) => {
      searchParams.append(key, value);
    });
  return `${pathname}?${searchParams.toString()}`;
}
