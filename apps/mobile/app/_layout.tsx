import { useEffect, useMemo } from "react";
import { Stack } from "expo-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ActivityIndicator, SafeAreaView, StyleSheet } from "react-native";
import { useSessionStore } from "../src/state/session";

const queryClient = new QueryClient();

export default function RootLayout() {
  const hasHydrated = useSessionStore((state) => state.hasHydrated);
  const bootstrap = useSessionStore((state) => state.bootstrap);
  const client = useMemo(() => queryClient, []);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  if (!hasHydrated) {
    return (
      <SafeAreaView style={styles.loading}>
        <ActivityIndicator size="large" color="#b0522f" />
      </SafeAreaView>
    );
  }

  return (
    <QueryClientProvider client={client}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="project/[id]" />
      </Stack>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    alignItems: "center",
    backgroundColor: "#f5efea",
    flex: 1,
    justifyContent: "center",
  },
});
