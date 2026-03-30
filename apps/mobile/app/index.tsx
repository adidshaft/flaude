import { Redirect } from "expo-router";
import { useSessionStore } from "../src/state/session";

export default function Index() {
  const accessToken = useSessionStore((state) => state.accessToken);
  return <Redirect href={accessToken ? "/(tabs)" : "/sign-in"} />;
}
