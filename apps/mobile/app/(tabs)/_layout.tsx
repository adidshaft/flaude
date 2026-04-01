import { Redirect, Tabs } from "expo-router";
import { useCallback, useEffect } from "react";
import { Feather } from "@expo/vector-icons";
import { Platform, Pressable, Text, View, useWindowDimensions } from "react-native";
import { useStartupMetricsStore } from "../../src/lib/startup-metrics";
import { useSessionStore } from "../../src/state/session";
import { useThemeStore } from "../../src/theme/store";

const TAB_META: Record<string, { icon: keyof typeof Feather.glyphMap; label: string }> = {
  index: { icon: "home", label: "Home" },
  chat: { icon: "message-square", label: "Chat" },
  terminal: { icon: "terminal", label: "Terminal" },
  projects: { icon: "folder", label: "Projects" },
  usage: { icon: "pie-chart", label: "Usage" },
  more: { icon: "more-horizontal", label: "More" },
};

function FloatingTabBar({ state, navigation }: any) {
  const tokens = useThemeStore((current) => current.tokens);
  const { width } = useWindowDimensions();
  const containerWidth = Math.min(width - 32, 420);
  const isCypherpunk = tokens.mode === "cypherpunk";
  const shadowOpacity = { light: 0.08, dark: 0.2, cypherpunk: 0 }[tokens.mode];
  const visibleRoutes = state.routes.filter((route: any) => !["inbox", "runs"].includes(route.name));

  const handleTabPress = useCallback(
    (route: any, isFocused: boolean) => {
      const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
      if (!isFocused && !event.defaultPrevented) {
        navigation.navigate(route.name);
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
          backgroundColor: tokens.navBackground,
          borderColor: isCypherpunk ? tokens.navBorder : "transparent",
          borderRadius: 99,
          borderWidth: isCypherpunk ? 1 : 0,
          elevation: 12,
          flexDirection: "row",
          gap: 6,
          height: 62,
          overflow: "hidden",
          paddingHorizontal: 8,
          shadowColor: isCypherpunk ? tokens.navBorder : "#000",
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity,
          shadowRadius: 32,
          width: containerWidth,
        }}
      >
        {visibleRoutes.map((route: any) => {
          const isFocused = state.index === state.routes.indexOf(route);
          const meta = TAB_META[route.name] ?? { icon: "circle", label: route.name };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              hitSlop={10}
              onPress={() => handleTabPress(route, isFocused)}
              style={({ pressed }) => ({
                alignItems: "center",
                backgroundColor: isFocused ? tokens.navActiveBg : "transparent",
                borderRadius: 99,
                flex: isFocused ? 2 : 1,
                flexDirection: "row",
                height: 48,
                justifyContent: "center",
                opacity: pressed ? 0.65 : 1,
              })}
            >
              <Feather
                color={isFocused ? tokens.navActiveText : tokens.navInactiveText}
                name={meta.icon}
                size={18}
              />
              {isFocused ? (
                <Text
                  numberOfLines={1}
                  style={{
                    color: tokens.navActiveText,
                    fontFamily: tokens.fontStrong,
                    fontSize: 13,
                    fontWeight: "700",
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

  useEffect(() => {
    markStartup("tabs_layout_mounted");
  }, [markStartup]);

  if (!accessToken) {
    return <Redirect href="/sign-in" />;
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
      <Tabs.Screen name="terminal" options={{ title: "Terminal" }} />
      <Tabs.Screen name="projects" options={{ title: "Projects" }} />
      <Tabs.Screen name="runs" options={{ href: null, title: "Runs" }} />
      <Tabs.Screen name="usage" options={{ title: "Usage" }} />
      <Tabs.Screen name="inbox" options={{ href: null, title: "Inbox" }} />
      <Tabs.Screen name="more" options={{ title: "More" }} />
    </Tabs>
  );
}
