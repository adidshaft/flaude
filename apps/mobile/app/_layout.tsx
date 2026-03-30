import { useEffect } from "react";
import { AppState } from "react-native";
import { Stack } from "expo-router";
import { useFonts } from "expo-font";
import { QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query";
import { ActivityIndicator, SafeAreaView, StyleSheet } from "react-native";
import { useNotificationDeepLinks, useNotificationRegistration } from "../src/lib/notifications";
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
  const [fontsLoaded] = useFonts(fontAssets);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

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

  if (!hasHydrated) {
    return (
      <SafeAreaView style={styles.loading}>
        <ActivityIndicator size="large" color="#b0522f" />
      </SafeAreaView>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <NotificationLifecycle fontsLoaded={fontsLoaded} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="project/[id]" />
      </Stack>
    </QueryClientProvider>
  );
}

function NotificationLifecycle({ fontsLoaded }: { fontsLoaded: boolean }) {
  useNotificationDeepLinks();
  useNotificationRegistration({ enabled: fontsLoaded });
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
