import { useEffect } from "react";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { resolveNotificationRoute, type NotificationData } from "./notification-routing";

export function useNotificationDeepLinks() {
  useEffect(() => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldPlaySound: false,
        shouldShowBanner: true,
        shouldSetBadge: false,
        shouldShowAlert: true,
        shouldShowList: true,
      }),
    });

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
