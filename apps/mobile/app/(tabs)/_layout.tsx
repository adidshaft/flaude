import { Tabs } from "expo-router";
import { LayoutAnimation, Platform, Pressable, Text, UIManager, View } from "react-native";

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

import { Feather } from "@expo/vector-icons";
import { useThemeStore } from "../../src/theme/store";

function FloatingTabBar({ state, descriptors, navigation }: any) {
  const tokens = useThemeStore((s) => s.tokens);
  const mode = useThemeStore((s) => s.mode);
  
  const capsuleBg = mode === "light" ? "#111111" : mode === "dark" ? "#FAFAFA" : "#000000";
  const activePillBg = mode === "light" ? "#333333" : mode === "dark" ? "#EAEAEA" : "#003B00";
  const activeText = mode === "light" ? "#FFFFFF" : mode === "dark" ? "#111111" : "#00FF41";
  const inactiveIcon = mode === "light" ? "#888888" : mode === "dark" ? "#888888" : "#008F11";
  const capsuleBorder = mode === "cypherpunk" ? "#00FF41" : "transparent";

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
          flexDirection: "row",
          backgroundColor: capsuleBg,
          borderRadius: 99,
          paddingHorizontal: 8,
          paddingVertical: 8,
          elevation: 10,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.15,
          shadowRadius: 16,
          borderWidth: mode === "cypherpunk" ? 1 : 0,
          borderColor: capsuleBorder,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {state.routes.map((route: any, index: number) => {
          const { options } = descriptors[route.key];

          // Skip hidden screens
          if (route.name === "usage" || route.name === "inbox") {
            return null;
          }

          const label =
            options.tabBarLabel !== undefined
              ? options.tabBarLabel
              : options.title !== undefined
                ? options.title
                : route.name;

          const isFocused = state.index === index;

          const onPress = () => {
             const event = navigation.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
             });

             if (!isFocused && !event.defaultPrevented) {
               LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
               navigation.navigate(route.name, route.params);
             }
          };

          const onLongPress = () => {
            navigation.emit({
              type: "tabLongPress",
              target: route.key,
            });
          };

          let iconName: keyof typeof Feather.glyphMap = "circle";
          if (route.name === "index") iconName = "home";
          if (route.name === "chat") iconName = "message-square";
          if (route.name === "runs") iconName = "activity";
          if (route.name === "more") iconName = "grid";

          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={options.tabBarAccessibilityLabel}
              testID={options.tabBarTestID}
              onPress={onPress}
              onLongPress={onLongPress}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: isFocused ? activePillBg : "transparent",
                paddingHorizontal: isFocused ? 18 : 12,
                paddingVertical: 10,
                borderRadius: 99,
                marginLeft: index === 0 ? 0 : 4,
              }}
            >
              <Feather name={iconName} size={20} color={isFocused ? activeText : inactiveIcon} />
              {isFocused ? (
                <Text
                  style={{
                    color: activeText,
                    fontWeight: "600",
                    fontFamily: tokens.fontStrong,
                    fontSize: 14,
                    marginLeft: 8,
                  }}
                >
                  {label as string}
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
  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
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
