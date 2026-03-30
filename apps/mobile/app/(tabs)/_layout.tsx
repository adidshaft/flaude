import { Tabs } from "expo-router";
import { fontFamilies } from "../../src/theme/typography";

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: "#a04d2f",
        tabBarActiveBackgroundColor: "#f6eee6",
        tabBarHideOnKeyboard: true,
        tabBarInactiveTintColor: "#8f7d6d",
        tabBarItemStyle: {
          borderRadius: 14,
          marginHorizontal: 4,
          marginVertical: 6,
          paddingVertical: 4,
        },
        tabBarLabelStyle: {
          fontFamily: fontFamilies.medium,
          fontSize: 12,
        },
        tabBarStyle: {
          backgroundColor: "#fffefb",
          borderTopColor: "#ebdfd5",
          height: 58,
          paddingBottom: 7,
          paddingHorizontal: 8,
          paddingTop: 5,
        },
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
