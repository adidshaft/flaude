import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { fontFamilies } from "../../src/theme/typography";

const tabIcons = {
  chat: { active: "sparkles", inactive: "sparkles-outline" },
  index: { active: "home", inactive: "home-outline" },
  more: { active: "options", inactive: "options-outline" },
  runs: { active: "terminal", inactive: "terminal-outline" },
} as const;

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: "#a04d2f",
        tabBarHideOnKeyboard: true,
        tabBarInactiveTintColor: "#8f7d6d",
        tabBarIconStyle: {
          marginBottom: 1,
        },
        tabBarItemStyle: {
          paddingVertical: 3,
        },
        tabBarLabelStyle: {
          fontFamily: fontFamilies.medium,
          fontSize: 11,
        },
        tabBarStyle: {
          backgroundColor: "#fffefb",
          borderTopColor: "#ebdfd5",
          height: 60,
          paddingBottom: 6,
          paddingTop: 5,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons
              color={color}
              name={focused ? tabIcons.index.active : tabIcons.index.inactive}
              size={size}
            />
          ),
          title: "Home",
        }}
      />
      <Tabs.Screen
        name="chat"
        options={{
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons
              color={color}
              name={focused ? tabIcons.chat.active : tabIcons.chat.inactive}
              size={size}
            />
          ),
          title: "Chat",
        }}
      />
      <Tabs.Screen
        name="runs"
        options={{
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons
              color={color}
              name={focused ? tabIcons.runs.active : tabIcons.runs.inactive}
              size={size}
            />
          ),
          title: "Runs",
        }}
      />
      <Tabs.Screen name="usage" options={{ href: null, title: "Usage" }} />
      <Tabs.Screen name="inbox" options={{ href: null, title: "Inbox" }} />
      <Tabs.Screen
        name="more"
        options={{
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons
              color={color}
              name={focused ? tabIcons.more.active : tabIcons.more.inactive}
              size={size}
            />
          ),
          title: "More",
        }}
      />
    </Tabs>
  );
}
