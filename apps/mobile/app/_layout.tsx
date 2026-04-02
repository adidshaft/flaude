import { useEffect } from "react";
import { AppState } from "react-native";
import { Stack } from "expo-router";
import { useFonts } from "expo-font";
import { QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query";
import { ActivityIndicator, SafeAreaView, StyleSheet } from "react-native";
import { useNotificationDeepLinks, useNotificationRegistration } from "../src/lib/notifications";
import { reconcileStoredSession } from "../src/lib/session-recovery";
import { useStartupMetricsStore } from "../src/lib/startup-metrics";
import { useSessionStore } from "../src/state/session";
import { fontAssets } from "../src/theme/typography";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnReconnect: true,
      retry: 1,
      staleTime: 30_000,
    },
  },
});

export default function RootLayout() {
  const hasHydrated = useSessionStore((state) => state.hasHydrated);
  const bootstrap = useSessionStore((state) => state.bootstrap);
  const markStartup = useStartupMetricsStore((state) => state.mark);
  const [fontsLoaded] = useFonts(fontAssets);

  useEffect(() => {
    markStartup("root_layout_mounted");
    void bootstrap().finally(() => {
      markStartup("session_bootstrap_complete");
    });
  }, [bootstrap, markStartup]);

  useEffect(() => {
    if (fontsLoaded) {
      markStartup("fonts_loaded");
    }
  }, [fontsLoaded, markStartup]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      focusManager.setFocused(nextState === "active");
    });

    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    focusManager.setFocused(AppState.currentState === "active");
  }, []);

  useEffect(() => {
    if (hasHydrated && fontsLoaded) {
      markStartup("root_layout_ready");
    }
  }, [fontsLoaded, hasHydrated, markStartup]);

  if (!hasHydrated || !fontsLoaded) {
    return (
      <SafeAreaView style={styles.loading}>
        <ActivityIndicator size="large" color="#b0522f" />
      </SafeAreaView>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <SessionLifecycle />
      <NotificationLifecycle />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="project/[id]" />
      </Stack>
    </QueryClientProvider>
  );
}

function NotificationLifecycle() {
  useNotificationDeepLinks();
  useNotificationRegistration();
  return null;
}

function SessionLifecycle() {
  const accessToken = useSessionStore((state) => state.accessToken);
  const hasHydrated = useSessionStore((state) => state.hasHydrated);
  const hasResolvedSession = useSessionStore((state) => state.hasResolvedSession);
  const setSessionResolved = useSessionStore((state) => state.setSessionResolved);

  useEffect(() => {
    if (!hasHydrated) {
      return;
    }

    if (!accessToken) {
      if (!hasResolvedSession) {
        setSessionResolved(true);
      }
      return;
    }

    if (!hasResolvedSession) {
      void reconcileStoredSession();
    }
  }, [accessToken, hasHydrated, hasResolvedSession, setSessionResolved]);

  useEffect(() => {
    if (!hasHydrated) {
      return;
    }

    let previousState = AppState.currentState;
    const subscription = AppState.addEventListener("change", (nextState) => {
      const shouldRefresh =
        previousState !== "active" &&
        nextState === "active" &&
        Boolean(useSessionStore.getState().accessToken);

      previousState = nextState;

      if (shouldRefresh) {
        void reconcileStoredSession();
      }
    });

    return () => {
      subscription.remove();
    };
  }, [hasHydrated]);

  return null;
}

const styles = StyleSheet.create({
  loading: {
    alignItems: "center",
    backgroundColor: "#f6f1eb",
    flex: 1,
    justifyContent: "center",
  },
});
