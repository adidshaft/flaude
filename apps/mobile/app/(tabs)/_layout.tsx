/**
 * Hybrid Tab Bar – Segmented Control
 *
 * Collapsed state : H · C · R · M (single-letter pills, active one labelled)
 * Expanded state  : [Home ▸] | Workspace · Quick Actions · Projects
 *                   (triggered by tapping "Home" while Home is already focused)
 *
 * Animation strategy
 * ──────────────────
 * expandAnim (0 → 1) drives everything via interpolation:
 *   • Parent tabs     : opacity 1→0, translateY 0→-4  (native driver ✓)
 *   • Sub-menu items  : opacity 0→1, translateY 6→0   (native driver ✓)
 *   • Active pill bg  : backgroundColor swap          (JS driver, instant)
 *
 * The outer wrapper uses `overflow: hidden` + width so both layers sit at
 * the same position and cross-fade cleanly without layout jumping.
 */

import { Tabs } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  UIManager,
  View,
} from "react-native";
import { useThemeStore } from "../../src/theme/store";

// ─── Android LayoutAnimation setup ──────────────────────────────────────────
if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// ─── Types & constants ───────────────────────────────────────────────────────
type HomeMenu = "workspace" | "quick_actions" | "projects";

const HOME_MENU_ITEMS: { key: HomeMenu; label: string; short: string }[] = [
  { key: "workspace",    label: "Workspace",     short: "WS" },
  { key: "quick_actions",label: "Quick Actions", short: "QA" },
  { key: "projects",     label: "Projects",      short: "PR" },
];

const TAB_LABELS: Record<string, string> = {
  index: "Home",
  chat:  "Chat",
  runs:  "Runs",
  more:  "More",
};

// Spring config — snappy but smooth, like a physical object
const SPRING_CFG = { tension: 280, friction: 26, useNativeDriver: true };

// ─── FloatingTabBar ──────────────────────────────────────────────────────────
function FloatingTabBar({ state, navigation }: any) {
  const tokens = useThemeStore((s) => s.tokens);

  // ── State ──────────────────────────────────────────────────────────────────
  const [expanded, setExpanded]           = useState(false);
  const [activeMenu, setActiveMenu]       = useState<HomeMenu>("workspace");

  // ── Animation refs ─────────────────────────────────────────────────────────
  // 0 = collapsed, 1 = expanded (native driver for opacity/translate)
  const anim = useRef(new Animated.Value(0)).current;

  // ── Derived interpolations ─────────────────────────────────────────────────
  // Parent tabs: visible when collapsed, hidden when expanded
  const parentOpacity = anim.interpolate({
    inputRange:  [0, 0.6, 1],
    outputRange: [1, 0,   0],
    extrapolate: "clamp",
  });
  const parentTranslateY = anim.interpolate({
    inputRange:  [0, 1],
    outputRange: [0, -5],
    extrapolate: "clamp",
  });

  // Sub-menu: hidden when collapsed, visible when expanded
  const subOpacity = anim.interpolate({
    inputRange:  [0, 0.4, 1],
    outputRange: [0, 0,   1],
    extrapolate: "clamp",
  });
  const subTranslateY = anim.interpolate({
    inputRange:  [0, 1],
    outputRange: [5, 0],
    extrapolate: "clamp",
  });

  // ── Helpers ────────────────────────────────────────────────────────────────
  const springTo = useCallback((toValue: number) => {
    Animated.spring(anim, { toValue, ...SPRING_CFG }).start();
  }, [anim]);

  const expand = useCallback(() => {
    setExpanded(true);
    springTo(1);
  }, [springTo]);

  const collapse = useCallback(() => {
    setExpanded(false);
    springTo(0);
  }, [springTo]);

  // ── Press handlers ─────────────────────────────────────────────────────────
  const handleParentPress = useCallback((route: any, isFocused: boolean) => {
    if (route.name === "index") {
      if (isFocused) {
        // Home is already focused → toggle sub-menu
        expanded ? collapse() : expand();
      } else {
        // Switching to Home from another tab — navigate, don't open sub-menu
        collapse();
        const evt = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
        if (!evt.defaultPrevented) navigation.navigate(route.name);
      }
    } else {
      // Any non-Home tab: always collapse and navigate
      collapse();
      const evt = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
      if (!isFocused && !evt.defaultPrevented) navigation.navigate(route.name);
    }
  }, [expanded, expand, collapse, navigation]);

  // ── Visible routes ─────────────────────────────────────────────────────────
  const visibleRoutes = state.routes.filter(
    (r: any) => !["usage", "inbox"].includes(r.name),
  );

  // ── Theme ──────────────────────────────────────────────────────────────────
  const isCypherpunk = tokens.mode === "cypherpunk";

  // Shadow is theme-aware
  const shadowOpacity = { light: 0.10, dark: 0.26, cypherpunk: 0 }[tokens.mode];

  // A subtle glow border for cypherpunk
  const borderColor = isCypherpunk
    ? expanded ? tokens.navActiveText : tokens.navBorder
    : tokens.navBorder;

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        bottom:   Platform.OS === "ios" ? 32 : 24,
        left:  0,
        right: 0,
        alignItems: "center",
      }}
    >
      {/* Outer pill container */}
      <View
        pointerEvents="auto"
        style={{
          flexDirection:     "row",
          backgroundColor:   tokens.navBackground,
          borderRadius:      99,
          paddingHorizontal: 6,
          paddingVertical:   6,
          elevation:         10,
          shadowColor:       isCypherpunk ? tokens.navBorder : "#000",
          shadowOffset:      { width: 0, height: 6 },
          shadowOpacity,
          shadowRadius:      18,
          borderWidth:       1,
          borderColor,
          alignItems:        "center",
        }}
      >

        {/* ── COLLAPSED LAYER: parent tabs ──────────────────────────────── */}
        {/*
          We always render both layers but control visibility via opacity +
          absolute positioning. This way React Native doesn't remount/reorder
          elements and the spring runs cleanly.

          However, because `position: absolute` on inner Views inside a flex
          container is awkward on RN, we use a simpler approach:
          render only the active layer, animate the transition.
          The outer container width is governed by whichever is shown.
        */}
        {!expanded ? (
          <Animated.View
            style={{
              flexDirection: "row",
              alignItems:    "center",
              opacity:       parentOpacity,
              transform:     [{ translateY: parentTranslateY }],
            }}
          >
            {visibleRoutes.map((route: any, visIdx: number) => {
              const origIdx   = state.routes.indexOf(route);
              const isFocused = state.index === origIdx;
              const label     = TAB_LABELS[route.name] ?? route.name;

              return (
                <Pressable
                  key={route.key}
                  accessibilityRole="button"
                  accessibilityState={isFocused ? { selected: true } : {}}
                  hitSlop={10}
                  onPress={() => handleParentPress(route, isFocused)}
                  style={({ pressed }) => ({
                    flexDirection:     "row",
                    alignItems:        "center",
                    justifyContent:    "center",
                    backgroundColor:   isFocused ? tokens.navActiveBg : "transparent",
                    paddingHorizontal: isFocused ? 16 : 11,
                    paddingVertical:   9,
                    borderRadius:      99,
                    marginLeft:        visIdx === 0 ? 0 : 3,
                    minHeight:         42,
                    opacity:           pressed ? 0.65 : 1,
                  })}
                >
                  {/* Single-letter marker */}
                  <Text
                    style={{
                      color:       isFocused ? tokens.navActiveText : tokens.navInactiveText,
                      fontFamily:  tokens.fontMonoStrong,
                      fontSize:    13,
                      fontWeight:  "700",
                      minWidth:    13,
                      textAlign:   "center",
                      letterSpacing: isCypherpunk ? 0.5 : 0,
                    }}
                  >
                    {label[0]}
                  </Text>

                  {/* Label expands when focused */}
                  {isFocused ? (
                    <Text
                      style={{
                        color:      tokens.navActiveText,
                        fontFamily: tokens.fontStrong ?? tokens.fontMonoStrong,
                        fontWeight: "600",
                        fontSize:   14,
                        marginLeft: 7,
                      }}
                    >
                      {label}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </Animated.View>
        ) : (
          /* ── EXPANDED LAYER: Home pill + divider + sub-menu ─────────── */
          <Animated.View
            style={{
              flexDirection: "row",
              alignItems:    "center",
              opacity:       subOpacity,
              transform:     [{ translateY: subTranslateY }],
            }}
          >
            {/* Home pill — tap to collapse */}
            <Pressable
              accessibilityRole="button"
              hitSlop={10}
              onPress={collapse}
              style={({ pressed }) => ({
                flexDirection:     "row",
                alignItems:        "center",
                backgroundColor:   tokens.navActiveBg,
                paddingHorizontal: 16,
                paddingVertical:   9,
                borderRadius:      99,
                minHeight:         42,
                opacity:           pressed ? 0.65 : 1,
              })}
            >
              <Text
                style={{
                  color:      tokens.navActiveText,
                  fontFamily: tokens.fontMonoStrong,
                  fontSize:   13,
                  fontWeight: "700",
                }}
              >
                H
              </Text>
              <Text
                style={{
                  color:      tokens.navActiveText,
                  fontFamily: tokens.fontStrong ?? tokens.fontMonoStrong,
                  fontWeight: "600",
                  fontSize:   14,
                  marginLeft: 7,
                }}
              >
                Home
              </Text>
            </Pressable>

            {/* Visual divider */}
            <View
              style={{
                width:             StyleSheet.hairlineWidth + 0.5,
                height:            22,
                backgroundColor:   tokens.navBorder,
                marginHorizontal:  8,
                opacity:           0.7,
              }}
            />

            {/* Sub-menu segmented items */}
            {HOME_MENU_ITEMS.map((item, idx) => {
              const isActive = activeMenu === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => setActiveMenu(item.key)}
                  hitSlop={6}
                  style={({ pressed }) => ({
                    paddingHorizontal: 14,
                    paddingVertical:   9,
                    borderRadius:      99,
                    backgroundColor:   isActive ? tokens.navActiveBg : "transparent",
                    marginLeft:        idx === 0 ? 0 : 3,
                    minHeight:         42,
                    justifyContent:    "center",
                    opacity:           pressed ? 0.65 : 1,
                  })}
                >
                  <Text
                    style={{
                      color:       isActive ? tokens.navActiveText : tokens.navInactiveText,
                      fontFamily:  tokens.fontStrong ?? tokens.fontMonoStrong,
                      fontSize:    13,
                      fontWeight:  isActive ? "700" : "500",
                      letterSpacing: isCypherpunk && isActive ? 0.3 : 0,
                    }}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </Animated.View>
        )}
      </View>
    </View>
  );
}


// ─── Root layout ─────────────────────────────────────────────────────────────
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
      <Tabs.Screen name="index"  options={{ title: "Home"  }} />
      <Tabs.Screen name="chat"   options={{ title: "Chat"  }} />
      <Tabs.Screen name="runs"   options={{ title: "Runs"  }} />
      <Tabs.Screen name="usage"  options={{ href: null, title: "Usage"  }} />
      <Tabs.Screen name="inbox"  options={{ href: null, title: "Inbox"  }} />
      <Tabs.Screen name="more"   options={{ title: "More"  }} />
    </Tabs>
  );
}
