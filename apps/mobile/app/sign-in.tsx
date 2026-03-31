import { useState } from "react";
import { router } from "expo-router";
import { Text, View } from "react-native";
import { ActionButton, Field, Muted, Screen } from "../src/components/primitives";
import { api } from "../src/lib/api";
import { useSessionStore } from "../src/state/session";

const DEFAULT_EMAIL = __DEV__ ? "demo@flaude.app" : "";
const DEFAULT_NAME = __DEV__ ? "Flaude Builder" : "";
const DEFAULT_PASSWORD = __DEV__ ? "mobile-first" : "";

export default function SignInScreen() {
  const deviceId = useSessionStore((state) => state.deviceId);
  const setApiBaseUrl = useSessionStore((state) => state.setApiBaseUrl);
  const setSession = useSessionStore((state) => state.setSession);
  const sessionNotice = useSessionStore((state) => state.sessionNotice);
  const setSessionNotice = useSessionStore((state) => state.setSessionNotice);
  const setUser = useSessionStore((state) => state.setUser);
  const apiBaseUrl = useSessionStore((state) => state.apiBaseUrl);

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState(DEFAULT_EMAIL);
  const [name, setName] = useState(DEFAULT_NAME);
  const [password, setPassword] = useState(DEFAULT_PASSWORD);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  async function submit() {
    try {
      setPending(true);
      setError(null);
      const response =
        mode === "login"
          ? await api.login({ deviceId, email, password })
          : await api.register({ deviceId, email, name, password });

      setSessionNotice(null);
      await setSession(response.tokens, {
        currentWorkspaceId: response.currentWorkspaceId,
        user: response.user,
      });
      setUser(response.user);
      router.replace("/(tabs)");
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : "Sign-in failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Screen>
      <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 48, justifyContent: "space-between" }}>
        {/* Top: Minimal Welcome */}
        <View style={{ gap: 8 }}>
          <Text
            style={{
              color: "#FFFFFF",
              fontSize: 48,
              fontWeight: "800",
              letterSpacing: -1,
              lineHeight: 52,
            }}
          >
            Welcome to{"\n"}Flaude
          </Text>
        </View>

        {/* Bottom: Minimal Form and Actions */}
        <View style={{ gap: 16, paddingBottom: 48 }}>
          {sessionNotice ? <Text style={{ color: "#f0b86d", fontWeight: "600" }}>{sessionNotice}</Text> : null}
          {error ? <Text style={{ color: "#FF4141", fontWeight: "600" }}>{error}</Text> : null}
          
          <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-end" }}>
            <View style={{ flex: 1, gap: 12 }}>
              {mode === "register" ? (
                <Field
                  onChangeText={setName}
                  value={name}
                  placeholder="Your name"
                  style={{ backgroundColor: "transparent", borderBottomWidth: 1, borderColor: "#333", borderRadius: 0, paddingHorizontal: 0, color: "#FFF" }}
                />
              ) : null}
              <Field 
                autoCapitalize="none" 
                keyboardType="email-address" 
                onChangeText={setEmail} 
                value={email} 
                placeholder="Email address"
                style={{ backgroundColor: "transparent", borderBottomWidth: 1, borderColor: "#333", borderRadius: 0, paddingHorizontal: 0, color: "#FFF" }}
              />
              <Field 
                onChangeText={setPassword} 
                secureTextEntry 
                value={password} 
                placeholder="Password"
                style={{ backgroundColor: "transparent", borderBottomWidth: 1, borderColor: "#333", borderRadius: 0, paddingHorizontal: 0, color: "#FFF" }}
              />
            </View>

            <View style={{ paddingBottom: 6 }}>
              <ActionButton onPress={() => void submit()} tone="primary">
                {pending ? "..." : "Start"}
              </ActionButton>
            </View>
          </View>

          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 24 }}>
             <Muted>
               <Text onPress={() => setMode(mode === "login" ? "register" : "login")}>
                 {mode === "login" ? "Create Account" : "Sign In instead"}
               </Text>
             </Muted>
             <Muted>
               <Text onPress={() => setShowAdvanced((current) => !current)}>
                 {showAdvanced ? "Hide settings" : "Connection details"}
               </Text>
             </Muted>
          </View>

          {showAdvanced ? (
            <View style={{ gap: 12, marginTop: 12}}>
              <Muted mono>{deviceId}</Muted>
              <Field autoCapitalize="none" onChangeText={setApiBaseUrl} value={apiBaseUrl} style={{ backgroundColor: "#111", color: "#FFF", borderColor: "#333", borderWidth: 1 }} />
            </View>
          ) : null}
        </View>
      </View>
    </Screen>
  );
}
