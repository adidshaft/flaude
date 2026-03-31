import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { Platform } from "react-native";
import { api } from "./api";
import {
  buildTokenHint,
  describeNotificationRegistrationError,
  mapNotificationPlatform,
  normalizeDevicePushToken,
  resolveExpoProjectId,
} from "./notification-device";
import { resolveNotificationRoute, type NotificationData } from "./notification-routing";
import { useSessionStore } from "../state/session";

export function useNotificationDeepLinks() {
  const queryClient = useQueryClient();
  const lastHandledSignatureRef = useRef<string | null>(null);

  useEffect(() => {
    try {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldPlaySound: false,
          shouldSetBadge: false,
          shouldShowBanner: true,
          shouldShowList: true,
        }),
      });
    } catch {
      return;
    }

    const routeFromResponse = (response: Notifications.NotificationResponse | null) => {
      const data = response?.notification.request.content.data as NotificationData;
      const route = resolveNotificationRoute(data);
      if (!route) {
        return;
      }

      const signature =
        [
          typeof data?.notificationId === "string" ? data.notificationId : null,
          typeof data?.path === "string" ? data.path : null,
          route.href,
        ]
          .filter(Boolean)
          .join("::") || route.href;

      if (lastHandledSignatureRef.current === signature) {
        return;
      }

      lastHandledSignatureRef.current = signature;
      void invalidateNotificationTargets(queryClient, data);

      router.push(route.href as never);
    };

    const responseSubscription = Notifications.addNotificationResponseReceivedListener((response) => {
      routeFromResponse(response);
    });

    void Notifications.getLastNotificationResponseAsync().then((response) => {
      routeFromResponse(response);
    });

    return () => {
      responseSubscription.remove();
    };
  }, [queryClient]);
}

export function useNotificationRegistration({ enabled = true }: { enabled?: boolean } = {}) {
  const queryClient = useQueryClient();
  const accessToken = useSessionStore((state) => state.accessToken);
  const currentWorkspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const setNotificationRegistration = useSessionStore((state) => state.setNotificationRegistration);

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

        if (permission.status !== "granted") {
          setNotificationRegistration({
            message: "Notification permission was not granted on this device.",
            status: "permission_denied",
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

        setNotificationRegistration({
          message: "Expo push token registered with the workspace control plane.",
          status: "registered",
          tokenHint: buildTokenHint(pushToken),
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
  }, [accessToken, currentWorkspaceId, enabled, queryClient, setNotificationRegistration]);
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
