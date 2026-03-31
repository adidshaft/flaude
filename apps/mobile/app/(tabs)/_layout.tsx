import { Tabs } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  Animated,
  Platform,
  Pressable,
  Text,
  UIManager,
  View,
} from "react-native";
import { useThemeStore } from "../../src/theme/store";

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// ─────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────
const SPRING = { tension: 300, friction: 30, useNativeDriver: false };
const SPRING_NATIVE = { tension: 300, friction: 30, useNativeDriver: true };

type HomeMenu = "workspace" | "quick_actions" | "projects";
const HOME_MENU_ITEMS: { key: HomeMenu; label: string }[] = [
  { key: "workspace", label: "Workspace" },
  { key: "quick_actions", label: "Quick Actions" },
  { key: "projects", label: "Projects" },
];

const TAB_LABELS: Record<string, string> = {
  index: "Home",
  chat: "Chat",
  runs: "Runs",
  more: "More",
};

// ─────────────────────────────────────────────────────────────
// FloatingTabBar Component
// ─────────────────────────────────────────────────────────────
function FloatingTabBar({ state, descriptors, navigation }: any) {
  const tokens = useThemeStore((s) => s.tokens);

  // Whether the home sub-menu is open
  const [homeExpanded, setHomeExpanded] = useState(false);
  const [activeHomeMenu, setActiveHomeMenu] = useState<HomeMenu>("workspace");

  // Animated values
  const expandAnim = useRef(new Animated.Value(0)).current; // 0 = collapsed, 1 = expanded
  const pillAnim = useRef(new Animated.Value(0)).current;   // 0..2 → index of active sub-item
  const pillAnimIndex = useRef(0);

  // Derived: which parent tab index is the "index" (Home) tab
  const homeRouteIndex = state.routes.findIndex((r: any) => r.name === "index");
  const isHomeFocused = state.index === homeRouteIndex;

  const animateTo = useCallback(
    (expanded: boolean) => {
      Animated.spring(expandAnim, {
        toValue: expanded ? 1 : 0,
        ...SPRING,
      }).start();
    },
    [expandAnim],
  );

  const animatePill = useCallback(
    (toIndex: number) => {
      pillAnimIndex.current = toIndex;
      Animated.spring(pillAnim, {
        toValue: toIndex,
        ...SPRING,
      }).start();
    },
    [pillAnim],
  );

  const handleParentPress = useCallback(
    (route: any, isFocused: boolean) => {
      const isHomeRoute = route.name === "index";

      if (isHomeRoute) {
        if (isFocused) {
          // Toggle sub-menu
          const next = !homeExpanded;
          setHomeExpanded(next);
          animateTo(next);
        } else {
          // Navigate to home, but don't open sub-menu
          const event = navigation.emit({
            type: "tabPress",
            target: route.key,
            canPreventDefault: true,
          });
          if (!event.defaultPrevented) {
            navigation.navigate(route.name, route.params);
          }
          setHomeExpanded(false);
          animateTo(false);
        }
      } else {
        // Non-home tab — collapse home sub-menu first
        if (homeExpanded) {
          setHomeExpanded(false);
          animateTo(false);
        }
        const event = navigation.emit({
          type: "tabPress",
          target: route.key,
          canPreventDefault: true,
        });
        if (!isFocused && !event.defaultPrevented) {
          navigation.navigate(route.name, route.params);
        }
      }
    },
    [homeExpanded, navigation, animateTo],
  );

  const handleSubMenuPress = useCallback(
    (key: HomeMenu, index: number) => {
      setActiveHomeMenu(key);
      animatePill(index);
    },
    [animatePill],
  );

  // Sub-menu opacity (fade in)
  const subMenuOpacity = expandAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, 0, 1],
  });

  const subMenuTranslateY = expandAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [6, 0],
  });

  // Build visible parent tabs (skip hidden)
  const visibleParentRoutes = state.routes.filter(
    (r: any) => !["usage", "inbox"].includes(r.name),
  );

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
      <Animated.View
        pointerEvents="auto"
        style={{
          flexDirection: "row",
          backgroundColor: tokens.navBackground,
          borderRadius: 99,
          paddingHorizontal: 8,
          paddingVertical: 8,
          elevation: 10,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: tokens.mode === "light" ? 0.12 : 0.22,
          shadowRadius: 20,
          borderWidth: 1,
          borderColor: tokens.navBorder,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {/* ── Collapsed: all parent tabs ─────────────────── */}
        {!homeExpanded ? (
          visibleParentRoutes.map((route: any, visIndex: number) => {
            const originalIndex = state.routes.indexOf(route);
            const isFocused = state.index === originalIndex;
            const label = TAB_LABELS[route.name] ?? route.name;
            const isHome = route.name === "index";

            return (
              <Pressable
                key={route.key}
                accessibilityRole="button"
                accessibilityState={isFocused ? { selected: true } : {}}
                hitSlop={8}
                onPress={() => handleParentPress(route, isFocused)}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: isFocused ? tokens.navActiveBg : "transparent",
                  paddingHorizontal: isFocused ? 18 : 12,
                  paddingVertical: 10,
                  borderRadius: 99,
                  marginLeft: visIndex === 0 ? 0 : 4,
                  minHeight: 44,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <Text
                  style={{
                    color: isFocused ? tokens.navActiveText : tokens.navInactiveText,
                    fontFamily: tokens.fontMonoStrong,
                    fontSize: 13,
                    fontWeight: "700",
                    minWidth: 14,
                    textAlign: "center",
                    letterSpacing: isHome ? 0 : 0,
                  }}
                >
                  {label.charAt(0)}
                </Text>
                {isFocused ? (
                  <Text
                    style={{
                      color: tokens.navActiveText,
                      fontWeight: "600",
                      fontFamily: tokens.fontStrong,
                      fontSize: 14,
                      marginLeft: 8,
                    }}
                  >
                    {label}
                  </Text>
                ) : null}
              </Pressable>
            );
          })
        ) : (
          /* ── Expanded: Home icon + sub-menu segmented control ── */
          <>
            {/* Home icon pill (tap to collapse) */}
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => {
                setHomeExpanded(false);
                animateTo(false);
              }}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                backgroundColor: tokens.navActiveBg,
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderRadius: 99,
                minHeight: 44,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text
                style={{
                  color: tokens.navActiveText,
                  fontFamily: tokens.fontMonoStrong,
                  fontSize: 13,
                  fontWeight: "700",
                }}
              >
                H
              </Text>
              <Text
                style={{
                  color: tokens.navActiveText,
                  fontWeight: "600",
                  fontFamily: tokens.fontStrong,
                  fontSize: 14,
                  marginLeft: 8,
                }}
              >
                Home
              </Text>
            </Pressable>

            {/* Separator */}
            <View
              style={{
                width: 1,
                height: 20,
                backgroundColor: tokens.navBorder,
                marginHorizontal: 6,
                opacity: 0.6,
              }}
            />

            {/* Sub-menu items with sliding pill */}
            <Animated.View
              style={{
                flexDirection: "row",
                alignItems: "center",
                opacity: subMenuOpacity,
                transform: [{ translateY: subMenuTranslateY }],
                position: "relative",
              }}
            >
              {HOME_MENU_ITEMS.map((item, idx) => {
                const isActive = activeHomeMenu === item.key;
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => handleSubMenuPress(item.key, idx)}
                    hitSlop={4}
                    style={({ pressed }) => ({
                      paddingHorizontal: 14,
                      paddingVertical: 9,
                      borderRadius: 99,
                      backgroundColor: isActive ? tokens.navActiveBg : "transparent",
                      marginLeft: idx === 0 ? 0 : 3,
                      minHeight: 40,
                      justifyContent: "center",
                      opacity: pressed ? 0.7 : 1,
                    })}
                  >
                    <Text
                      style={{
                        color: isActive ? tokens.navActiveText : tokens.navInactiveText,
                        fontFamily: tokens.fontStrong,
                        fontSize: 13,
                        fontWeight: isActive ? "700" : "500",
                      }}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </Animated.View>
          </>
        )}
      </Animated.View>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────
// Layout
// ─────────────────────────────────────────────────────────────
export default function TabsLayout() {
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
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen name="chat" options={{ title: "Chat" }} />
      <Tabs.Screen name="runs" options={{ title: "Runs" }} />
      <Tabs.Screen name="usage" options={{ href: null, title: "Usage" }} />
      <Tabs.Screen name="inbox" options={{ href: null, title: "Inbox" }} />
      <Tabs.Screen name="more" options={{ title: "More" }} />
    </Tabs>
  );
}
