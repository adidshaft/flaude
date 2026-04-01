import { useEffect, useState } from "react";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { Field, Screen, useThemeStyles } from "../src/components/primitives";
import { api } from "../src/lib/api";
import { useSessionStore } from "../src/state/session";

const IS_DEV = typeof __DEV__ !== "undefined" && __DEV__;
const DEFAULT_EMAIL = IS_DEV ? "demo@flaude.app" : "";
const DEFAULT_NAME = IS_DEV ? "Flaude Builder" : "";
const DEFAULT_PASSWORD = IS_DEV ? "mobile-first" : "";

function isAuthMessage(value: string | null) {
  if (!value) {
    return false;
  }

  const normalizedValue = value.toLowerCase();
  return (
    normalizedValue.includes("sign in") ||
    normalizedValue.includes("session") ||
    normalizedValue.includes("password") ||
    normalizedValue.includes("expired") ||
    normalizedValue.includes("email") ||
    normalizedValue.includes("incorrect") ||
    normalizedValue.includes("connection") ||
    normalizedValue.includes("network")
  );
}

export default function SignInScreen() {
  const { tokens } = useThemeStyles();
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
  const visibleSessionNotice = isAuthMessage(sessionNotice) ? sessionNotice : null;
  const visibleError = error;

  useEffect(() => {
    if (!sessionNotice) {
      return;
    }

    if (!isAuthMessage(sessionNotice)) {
      setSessionNotice(null);
    }
  }, [sessionNotice, setSessionNotice]);

  async function submit() {
    try {
      setPending(true);
      setError(null);
      if (IS_DEV) {
        console.info("[sign-in] submit", { apiBaseUrl, deviceId, email, mode });
      }
      const response =
        mode === "login"
          ? await api.login({ deviceId, email, password })
          : await api.register({ deviceId, email, name, password });

      if (IS_DEV) {
        console.info("[sign-in] success", { sessionId: response.tokens.sessionId, workspaceId: response.currentWorkspaceId });
      }
      setSessionNotice(null);
      await setSession(response.tokens, {
        currentWorkspaceId: response.currentWorkspaceId,
        user: response.user,
      });
      setUser(response.user);
      router.replace("/(tabs)");
    } catch (submissionError) {
      if (IS_DEV) {
        console.error("[sign-in] failed", submissionError);
      }
      setError(submissionError instanceof Error ? submissionError.message : "Sign-in failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: "space-between" }}>
        {/* Top: Massive Negative Space & Branding Hero */}
        <View style={{ paddingTop: 80, paddingHorizontal: 28, gap: 12 }}>
          <View
            style={{
              height: 48,
              width: 48,
              borderRadius: 14,
              backgroundColor: tokens.primaryButton,
              alignItems: "center",
              justifyContent: "center",
              marginBottom: 16,
            }}
          >
            <Text
              style={{
                color: tokens.primaryButtonText,
                fontSize: 24,
                fontWeight: "900",
                fontFamily: tokens.fontStrong,
              }}
            >
              F
            </Text>
          </View>
          <Text
            style={{
              color: tokens.text,
              fontFamily: tokens.fontStrong,
              fontSize: 48,
              fontWeight: "900",
              letterSpacing: -1.5,
              lineHeight: 52,
            }}
          >
            Welcome{"\n"}back.
          </Text>
          <Text
            style={{
              color: tokens.textMuted,
              fontFamily: tokens.fontProse,
              fontSize: 17,
              lineHeight: 24,
              marginTop: 6,
            }}
          >
            Sign in to manage your workspaces, infrastructure, and deployed agents.
          </Text>
        </View>

        {/* Bottom: Chunky Form Area */}
        <View style={{ paddingHorizontal: 24, paddingBottom: 56, gap: 24 }}>
          {visibleSessionNotice ? (
            <Text style={{ color: tokens.pillWarningText, fontFamily: tokens.fontStrong, fontWeight: "600", paddingHorizontal: 4 }}>
              {visibleSessionNotice}
            </Text>
          ) : null}
          {visibleError ? (
            <Text style={{ color: tokens.pillDangerText, fontFamily: tokens.fontStrong, fontWeight: "600", paddingHorizontal: 4 }}>
              {visibleError}
            </Text>
          ) : null}

          <View style={{ gap: 12 }}>
            {mode === "register" ? (
              <Field
                onChangeText={setName}
                value={name}
                placeholder="Full name"
                placeholderTextColor={tokens.textMuted}
                style={{
                  backgroundColor: tokens.cardSubtle,
                  borderColor: tokens.border,
                  borderWidth: 1,
                  borderRadius: 16,
                  minHeight: 60,
                  paddingHorizontal: 20,
                  fontSize: 17,
                  color: tokens.text,
                  fontFamily: tokens.fontProse,
                }}
              />
            ) : null}
            <Field
              autoCapitalize="none"
              keyboardType="email-address"
              onChangeText={setEmail}
              value={email}
              placeholder="Email address"
              placeholderTextColor={tokens.textMuted}
              style={{
                backgroundColor: tokens.cardSubtle,
                borderColor: tokens.border,
                borderWidth: 1,
                borderRadius: 16,
                minHeight: 60,
                paddingHorizontal: 20,
                fontSize: 17,
                color: tokens.text,
                fontFamily: tokens.fontProse,
              }}
            />
            <Field
              onChangeText={setPassword}
              secureTextEntry
              value={password}
              placeholder="Password"
              placeholderTextColor={tokens.textMuted}
              style={{
                backgroundColor: tokens.cardSubtle,
                borderColor: tokens.border,
                borderWidth: 1,
                borderRadius: 16,
                minHeight: 60,
                paddingHorizontal: 20,
                fontSize: 17,
                color: tokens.text,
                fontFamily: tokens.fontProse,
              }}
            />
          </View>

          <View style={{ gap: 20, marginTop: 4 }}>
            <Pressable
              onPress={() => void submit()}
              style={({ pressed }) => ({
                backgroundColor: tokens.primaryButton,
                borderRadius: 20,
                alignItems: "center",
                justifyContent: "center",
                minHeight: 60,
                opacity: pressed ? 0.8 : 1,
                shadowColor: tokens.primaryButton,
                shadowOffset: { width: 0, height: 8 },
                shadowOpacity: tokens.mode === "light" ? 0.2 : 0,
                shadowRadius: 16,
                elevation: 4,
              })}
            >
              <Text
                style={{
                  color: tokens.primaryButtonText,
                  fontFamily: tokens.fontStrong,
                  fontSize: 18,
                  fontWeight: "700",
                }}
              >
                {pending ? "Please wait..." : mode === "login" ? "Sign In" : "Create Account"}
              </Text>
            </Pressable>

            <View style={{ flexDirection: "row", justifyContent: "center", gap: 32 }}>
              <Text
                onPress={() => setMode(mode === "login" ? "register" : "login")}
                style={{ color: tokens.textMuted, fontFamily: tokens.fontStrong, fontSize: 15, fontWeight: "600" }}
              >
                {mode === "login" ? "Create Account" : "Sign in instead"}
              </Text>
              <Text
                onPress={() => setShowAdvanced((current) => !current)}
                style={{ color: tokens.textMuted, fontFamily: tokens.fontStrong, fontSize: 15, fontWeight: "600" }}
              >
                {showAdvanced ? "Hide advanced" : "Connection"}
              </Text>
            </View>
          </View>

          {showAdvanced ? (
            <View
              style={{
                backgroundColor: tokens.card,
                borderColor: tokens.border,
                borderWidth: 1,
                borderRadius: 20,
                padding: 20,
                gap: 12,
                marginTop: 8,
              }}
            >
              <Text style={{ color: tokens.text, fontFamily: tokens.fontStrong, fontSize: 16 }}>Advanced bounds</Text>
              <Text style={{ color: tokens.textMuted, fontFamily: tokens.fontMono, fontSize: 12 }}>Device: {deviceId}</Text>
              <Field
                autoCapitalize="none"
                onChangeText={setApiBaseUrl}
                value={apiBaseUrl}
                placeholderTextColor={tokens.textMuted}
                style={{
                  backgroundColor: tokens.cardSubtle,
                  color: tokens.text,
                  borderColor: tokens.border,
                  borderWidth: 1,
                  borderRadius: 14,
                  paddingHorizontal: 16,
                  minHeight: 52,
                  fontSize: 15,
                  fontFamily: tokens.fontMono,
                }}
              />
            </View>
          ) : null}
        </View>
      </View>
    </Screen>
  );
}
