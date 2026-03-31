import { useEffect } from "react";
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
      const route = resolveNotificationRoute(response?.notification.request.content.data as NotificationData);
      if (!route) {
        return;
      }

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
  }, []);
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
