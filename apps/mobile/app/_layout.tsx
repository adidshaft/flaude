import { useEffect } from "react";
import { AppState } from "react-native";
import { Stack } from "expo-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ActivityIndicator, SafeAreaView, StyleSheet } from "react-native";
import { useNotificationDeepLinks, useNotificationRegistration } from "../src/lib/notifications";
import { useSessionStore } from "../src/state/session";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnReconnect: true,
      retry: 1,
      staleTime: 10_000,
    },
  },
});

export default function RootLayout() {
  const hasHydrated = useSessionStore((state) => state.hasHydrated);
  const bootstrap = useSessionStore((state) => state.bootstrap);

  useNotificationDeepLinks();

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void queryClient.invalidateQueries();
      }
    });

    return () => {
      subscription.remove();
    };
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

const styles = StyleSheet.create({
  loading: {
    alignItems: "center",
    backgroundColor: "#f5efea",
    flex: 1,
    justifyContent: "center",
  },
});
