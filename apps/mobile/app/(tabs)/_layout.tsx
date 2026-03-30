import { Tabs } from "expo-router";
import { fontFamilies } from "../../src/theme/typography";

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: "#b0522f",
        tabBarHideOnKeyboard: true,
        tabBarInactiveTintColor: "#8a7867",
        tabBarItemStyle: {
          paddingVertical: 4,
        },
        tabBarLabelStyle: {
          fontFamily: fontFamilies.medium,
          fontSize: 12,
        },
        tabBarStyle: {
          backgroundColor: "#fffdf9",
          borderTopColor: "#eadfd6",
          height: 64,
          paddingBottom: 8,
          paddingTop: 6,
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
