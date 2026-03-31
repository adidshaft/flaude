import { Tabs } from "expo-router";
import { useCallback, useRef, useState, useEffect } from "react";
import {
  Animated,
  Platform,
  Pressable,
  Text,
  View,
  Dimensions,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useStartupMetricsStore } from "../../src/lib/startup-metrics";
import { useThemeStore } from "../../src/theme/store";

// ─── Types & constants ───────────────────────────────────────────────────────
type HomeMenu = "workspace" | "quick_actions" | "projects";

const HOME_MENU_ITEMS: { key: HomeMenu; label: string }[] = [
  { key: "workspace",     label: "Workspace" },
  { key: "quick_actions", label: "Quick Actions" },
  { key: "projects",      label: "Projects" },
];

const TAB_META: Record<string, { icon: keyof typeof Feather.glyphMap, label: string }> = {
  index: { icon: "home", label: "Home" },
  chat:  { icon: "message-square", label: "Chat" },
  runs:  { icon: "activity", label: "Runs" },
  more:  { icon: "more-horizontal", label: "More" },
};

// ─── FloatingTabBar ──────────────────────────────────────────────────────────
function FloatingTabBar({ state, navigation }: any) {
  const tokens = useThemeStore((s) => s.tokens);

  // ── State ──────────────────────────────────────────────────────────────────
  const [expanded, setExpanded] = useState(false);
  const [activeMenu, setActiveMenu] = useState<HomeMenu>("workspace");
  const [measurements, setMeasurements] = useState<Record<string, { x: number; width: number }>>({});

  // ── Container Dimensions ───────────────────────────────────────────────────
  const screenWidth = Dimensions.get("window").width;
  // Make it wide enough to comfortably fit icons + text
  const containerWidth = Math.min(screenWidth - 32, 420); 
  const containerHeight = 64;

  // ── Animation Refs ─────────────────────────────────────────────────────────
  // 0 = Collapsed (Parent Tabs), 1 = Expanded (Sub-menus)
  const anim = useRef(new Animated.Value(0)).current;
  
  // Indicator pill refs
  const indicatorX = useRef(new Animated.Value(0)).current;
  const indicatorW = useRef(new Animated.Value(0)).current;
  const hasSnapped = useRef(false);

  // ── Interpolations for Sliding Layouts (Native Driver Compatible) ──────────
  const parentTranslateX = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -containerWidth],
  });
  const parentOpacity = anim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 0, 0],
  });

  const subMenuTranslateX = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [containerWidth, 0],
  });
  const subMenuOpacity = anim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, 0, 1],
  });

  // ── Sync Pill when activeMenu or measurements change ───────────────────────
  useEffect(() => {
    const layout = measurements[activeMenu];
    if (layout && layout.width > 0) {
      if (!hasSnapped.current) {
        indicatorX.setValue(layout.x);
        indicatorW.setValue(layout.width);
        hasSnapped.current = true;
      } else {
        // useNativeDriver must be false here since width and left aren't supported natively
        Animated.parallel([
          Animated.spring(indicatorX, { toValue: layout.x, tension: 400, friction: 36, useNativeDriver: false }),
          Animated.spring(indicatorW, { toValue: layout.width, tension: 400, friction: 36, useNativeDriver: false }),
        ]).start();
      }
    }
  }, [activeMenu, measurements, indicatorX, indicatorW]);

  // ── Actions ────────────────────────────────────────────────────────────────
  const toggleExpand = useCallback(() => {
    const nextState = !expanded;
    setExpanded(nextState);
    Animated.spring(anim, {
      toValue: nextState ? 1 : 0,
      tension: 320,
      friction: 32,
      useNativeDriver: true, // TRUE for fluid transforms!
    }).start();
    
    if (!expanded) {
      hasSnapped.current = false;
    }
  }, [expanded, anim]);

  const forceCollapse = useCallback(() => {
    if (expanded) {
      setExpanded(false);
      Animated.spring(anim, {
        toValue: 0,
        tension: 320,
        friction: 32,
        useNativeDriver: true,
      }).start();
      hasSnapped.current = false;
    }
  }, [expanded, anim]);

  const handleParentPress = useCallback((route: any, isFocused: boolean) => {
    if (route.name === "index") {
      if (isFocused) {
        toggleExpand();
      } else {
        forceCollapse();
        const evt = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
        if (!evt.defaultPrevented) navigation.navigate(route.name);
      }
    } else {
      forceCollapse();
      const evt = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
      if (!isFocused && !evt.defaultPrevented) navigation.navigate(route.name);
    }
  }, [navigation, toggleExpand, forceCollapse]);

  // ── Render Helpers ─────────────────────────────────────────────────────────
  const visibleRoutes = state.routes.filter((r: any) => !["usage", "inbox"].includes(r.name));
  const isCypherpunk = tokens.mode === "cypherpunk";
  
  const shadowOpacity = { light: 0.08, dark: 0.20, cypherpunk: 0 }[tokens.mode];
  const borderColor = isCypherpunk
    ? expanded ? tokens.navActiveText : tokens.navBorder
    : tokens.navBorder;

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        bottom: Platform.OS === "ios" ? 32 : 24,
        left: 0,
        right: 0,
        alignItems: "center",
      }}
    >
      <View
        pointerEvents="auto"
        style={{
          width: containerWidth,
          height: containerHeight,
          backgroundColor: tokens.navBackground,
          borderRadius: 99,
          elevation: 12,
          shadowColor: isCypherpunk ? tokens.navBorder : "#000",
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity,
          shadowRadius: 32,
          borderWidth: 1,
          borderColor,
          overflow: "hidden", // Crucial for sliding
        }}
      >
        {/* ── COLLAPSED STATE (Parent Tabs) ────────────────────────────────────── */}
        <Animated.View
          pointerEvents={!expanded ? "auto" : "none"}
          style={{
            position: "absolute",
            width: "100%",
            height: "100%",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 8,
            transform: [{ translateX: parentTranslateX }],
            opacity: parentOpacity,
          }}
        >
          {visibleRoutes.map((route: any) => {
            const isFocused = state.index === state.routes.indexOf(route);
            const meta = TAB_META[route.name] || { icon: "circle", label: route.name };

            return (
              <Pressable
                key={route.key}
                accessibilityRole="button"
                accessibilityState={isFocused ? { selected: true } : {}}
                hitSlop={10}
                onPress={() => handleParentPress(route, isFocused)}
                style={({ pressed }) => ({
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  height: 48,
                  backgroundColor: isFocused ? tokens.navActiveBg : "transparent",
                  borderRadius: 99,
                  opacity: pressed ? 0.65 : 1,
                })}
              >
                <Feather
                  name={meta.icon}
                  size={18}
                  color={isFocused ? tokens.navActiveText : tokens.navInactiveText}
                />
                <Text
                  numberOfLines={1}
                  style={{
                    color: isFocused ? tokens.navActiveText : tokens.navInactiveText,
                    fontFamily: tokens.fontStrong,
                    fontSize: 13,
                    fontWeight: isFocused ? "700" : "600",
                    marginLeft: 6,
                  }}
                >
                  {meta.label}
                </Text>
              </Pressable>
            );
          })}
        </Animated.View>

        {/* ── EXPANDED SEGMENTED CONTROL ───────────────────────────────────────── */}
        <Animated.View
          pointerEvents={expanded ? "auto" : "none"}
          style={{
            position: "absolute",
            width: "100%",
            height: "100%",
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 8,
            transform: [{ translateX: subMenuTranslateX }],
            opacity: subMenuOpacity,
          }}
        >
          {/* Collapse Button (Home) */}
          <Pressable
            accessibilityRole="button"
            hitSlop={10}
            onPress={forceCollapse}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              height: 48,
              paddingHorizontal: 16,
              backgroundColor: tokens.navActiveBg,
              borderRadius: 99,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Feather name="home" size={18} color={tokens.navActiveText} />
            <Text
              style={{
                color: tokens.navActiveText,
                fontFamily: tokens.fontStrong,
                fontSize: 13,
                fontWeight: "700",
                marginLeft: 6,
              }}
            >
              Home
            </Text>
          </Pressable>

          <View style={{ width: 1, height: 24, backgroundColor: tokens.navBorder, marginHorizontal: 6, opacity: 0.3 }} />

          <View style={{ flex: 1, flexDirection: "row", position: "relative", alignItems: "center", justifyContent: "space-between" }}>
            {/* The Gliding Background Pill */}
            <Animated.View
              style={{
                position: "absolute",
                left: indicatorX,
                width: indicatorW,
                height: 48,
                backgroundColor: tokens.navActiveBg,
                borderRadius: 99,
              }}
            />

            {HOME_MENU_ITEMS.map((item) => {
              const isActive = activeMenu === item.key;
              return (
                <Pressable
                  key={item.key}
                  onLayout={(e) => {
                    const { x, width } = e.nativeEvent.layout;
                    setMeasurements((prev) => ({ ...prev, [item.key]: { x, width } }));
                  }}
                  onPress={() => setActiveMenu(item.key)}
                  hitSlop={6}
                  style={{
                    flex: 1,
                    height: 48,
                    alignItems: "center",
                    justifyContent: "center",
                    zIndex: 1, // Keep text above the gliding pill
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      color: isActive ? tokens.navActiveText : tokens.navInactiveText,
                      fontFamily: tokens.fontStrong,
                      fontSize: 12,
                      fontWeight: isActive ? "700" : "600",
                      opacity: isActive ? 1 : 0.8,
                    }}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>

      </View>
    </View>
  );
}

export default function TabsLayout() {
  const markStartup = useStartupMetricsStore((state) => state.mark);

  useEffect(() => {
    markStartup("tabs_layout_mounted");
  }, [markStartup]);

  return (
    <Tabs
      detachInactiveScreens
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        freezeOnBlur: true,
        headerShown: false,
        lazy: true,
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home"  }} />
      <Tabs.Screen name="chat"  options={{ title: "Chat"  }} />
      <Tabs.Screen name="runs"  options={{ title: "Runs"  }} />
      <Tabs.Screen name="usage" options={{ href: null, title: "Usage"  }} />
      <Tabs.Screen name="inbox" options={{ href: null, title: "Inbox"  }} />
      <Tabs.Screen name="more"  options={{ title: "More"  }} />
    </Tabs>
  );
}
