import { Redirect, Tabs } from "expo-router";
import { useCallback, useEffect } from "react";
import { Feather } from "@expo/vector-icons";
import { Platform, Pressable, Text, View, useWindowDimensions } from "react-native";
import {
  getVisibleTopLevelRoutes,
  normalizeTopLevelRouteName,
  topLevelRouteMeta,
} from "../../src/lib/navigation";
import { useStartupMetricsStore } from "../../src/lib/startup-metrics";
import { useSessionStore } from "../../src/state/session";
import { useThemeStore } from "../../src/theme/store";

function FloatingTabBar({ state, navigation }: any) {
  const tokens = useThemeStore((current) => current.tokens);
  const { width } = useWindowDimensions();
  const containerWidth = Math.min(width - 32, 420);
  const isCypherpunk = tokens.mode === "cypherpunk";
  const isReader = tokens.mode === "reader";
  const shadowOpacity = { light: 0.10, dark: 0.50, cypherpunk: 0, reader: 0.08 }[tokens.mode];
  const visibleRoutes = getVisibleTopLevelRoutes(state.routes);
  const focusedRouteName = normalizeTopLevelRouteName(state.routes[state.index]?.name ?? "");

  const handleTabPress = useCallback(
    (route: any, isFocused: boolean) => {
      const event = navigation.emit({
        type: "tabPress",
        target: route.key,
        canPreventDefault: true,
      });
      if (!isFocused && !event.defaultPrevented) {
        navigation.navigate(normalizeTopLevelRouteName(route.name));
      }
    },
    [navigation],
  );

  return (
    <View
      pointerEvents="box-none"
      style={{
        alignItems: "center",
        bottom: Platform.OS === "ios" ? 32 : 24,
        left: 0,
        position: "absolute",
        right: 0,
      }}
    >
      <View
        pointerEvents="auto"
        style={{
          alignItems: "center",
          backgroundColor: isCypherpunk
            ? tokens.navBackground
            : isReader
              ? "rgba(232,219,198,0.96)"
              : tokens.mode === "dark"
                ? "rgba(18,18,24,0.85)"
                : "rgba(248,248,250,0.96)",
          borderColor: isCypherpunk
            ? tokens.navBorder
            : isReader
              ? "rgba(180,155,120,0.45)"
              : tokens.mode === "dark"
                ? "rgba(255,255,255,0.10)"
                : "rgba(0,0,0,0.12)",
          borderRadius: 99,
          borderWidth: 1,
          elevation: 20,
          flexDirection: "row",
          gap: 2,
          height: 56,
          overflow: "hidden",
          paddingHorizontal: 6,
          shadowColor: isCypherpunk ? tokens.navBorder : "#000",
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: shadowOpacity,
          shadowRadius: 28,
          width: containerWidth,
        }}
      >
        {visibleRoutes.map((route: any) => {
          const normalizedRouteName = normalizeTopLevelRouteName(route.name);
          const isFocused = focusedRouteName === normalizedRouteName;
          const meta = topLevelRouteMeta[normalizedRouteName as keyof typeof topLevelRouteMeta] ?? {
            icon: "circle",
            label: normalizedRouteName,
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              hitSlop={10}
              onPress={() => handleTabPress(route, isFocused)}
              style={({ pressed }) => ({
                alignItems: "center",
                backgroundColor: isFocused
                  ? (isCypherpunk
                    ? tokens.navActiveBg
                    : isReader
                      ? "rgba(160,130,95,0.22)"
                      : tokens.mode === "dark"
                        ? "rgba(255,255,255,0.13)"
                        : "rgba(0,0,0,0.09)")
                  : "transparent",
                borderRadius: 99,
                flex: isFocused ? 2 : 1,
                flexDirection: "row",
                height: 44,
                justifyContent: "center",
                gap: 6,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Feather
                color={isFocused ? tokens.navActiveText : tokens.navInactiveText}
                name={meta.icon}
                size={16}
              />
              {isFocused ? (
                <Text
                  numberOfLines={1}
                  style={{
                    color: tokens.navActiveText,
                    fontFamily: tokens.fontStrong,
                    fontSize: 12,
                    fontWeight: "600",
                    marginLeft: 6,
                  }}
                >
                  {meta.label}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const markStartup = useStartupMetricsStore((state) => state.mark);
  const accessToken = useSessionStore((state) => state.accessToken);
  const currentWorkspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const hasResolvedSession = useSessionStore((state) => state.hasResolvedSession);
  const tokens = useThemeStore((state) => state.tokens);

  useEffect(() => {
    markStartup("tabs_layout_mounted");
  }, [markStartup]);

  if (!accessToken) {
    return <Redirect href="/sign-in" />;
  }

  if (!hasResolvedSession) {
    return (
      <View
        style={{
          alignItems: "center",
          backgroundColor: tokens.background,
          flex: 1,
          justifyContent: "center",
        }}
      >
        <Text
          style={{
            color: tokens.textMuted,
            fontFamily: tokens.fontStrong,
            fontSize: 14,
          }}
        >
          Restoring workspace session...
        </Text>
      </View>
    );
  }

  return (
    <Tabs
      key={currentWorkspaceId ?? "no-workspace"}
      detachInactiveScreens
      screenOptions={{
        freezeOnBlur: true,
        headerShown: false,
        lazy: true,
        tabBarHideOnKeyboard: true,
      }}
      tabBar={(props) => <FloatingTabBar {...props} />}
    >
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen name="chat" options={{ title: "Chat" }} />
      <Tabs.Screen name="terminal" options={{ title: "CLI" }} />
      <Tabs.Screen name="projects" options={{ href: null, title: "Projects" }} />
      <Tabs.Screen name="runs" options={{ href: null, title: "Runs" }} />
      <Tabs.Screen name="usage" options={{ href: null, title: "Usage" }} />
      <Tabs.Screen name="inbox" options={{ href: null, title: "Inbox" }} />
      <Tabs.Screen name="more" options={{ title: "More" }} />
    </Tabs>
  );
}
