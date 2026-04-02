import { useEffect, useState } from "react";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import {
  Card,
  Divider,
  Field,
  Heading,
  InlineRow,
  ListRow,
  Muted,
  Pill,
  Screen,
  SectionTitle,
  useThemeStyles,
} from "../src/components/primitives";
import { api } from "../src/lib/api";
import { trackActivationCheckpoint } from "../src/lib/activation-events";
import {
  getActivationCopy,
  getByokPrimer,
  getOnboardingPrimer,
  pickPreferredWorkspaceId,
} from "../src/lib/onboarding";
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
    normalizedValue.includes("network") ||
    normalizedValue.includes("workspace") ||
    normalizedValue.includes("beta") ||
    normalizedValue.includes("invite") ||
    normalizedValue.includes("byok") ||
    normalizedValue.includes("provider") ||
    normalizedValue.includes("billing")
  );
}

export default function SignInScreen() {
  const { tokens, mode } = useThemeStyles();
  const deviceId = useSessionStore((state) => state.deviceId);
  const setApiBaseUrl = useSessionStore((state) => state.setApiBaseUrl);
  const setSession = useSessionStore((state) => state.setSession);
  const sessionNotice = useSessionStore((state) => state.sessionNotice);
  const setSessionNotice = useSessionStore((state) => state.setSessionNotice);
  const setUser = useSessionStore((state) => state.setUser);
  const apiBaseUrl = useSessionStore((state) => state.apiBaseUrl);

  const [authMode, setAuthMode] = useState<"login" | "register">("login");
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
      const response =
        authMode === "login"
          ? await api.login({ deviceId, email, password })
          : await api.register({ deviceId, email, name, password });
      const preferredWorkspaceId = pickPreferredWorkspaceId(
        response.workspaces,
        response.currentWorkspaceId,
      );

      setSessionNotice(null);
      await setSession(response.tokens, {
        currentWorkspaceId: preferredWorkspaceId,
        user: response.user,
        workspaces: response.workspaces,
      });
      setUser(response.user);
      await trackActivationCheckpoint({
        checkpoint: "auth.signed_in",
        detail:
          authMode === "login"
            ? "Returned invited beta user signed in."
            : "Invited beta user created an account.",
        surface: "SignIn",
        workspaceId: preferredWorkspaceId,
      });
      router.replace("/(tabs)");
    } catch (submissionError) {
      if (IS_DEV) {
        console.debug("[sign-in] failed", submissionError);
      }
      setError(submissionError instanceof Error ? submissionError.message : "Sign-in failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: tokens.background }}>
      {/* Decorative background Elements */}
      <View style={{ position: 'absolute', top: '-10%', left: '-20%', width: 400, height: 400, borderRadius: 200, backgroundColor: tokens.primaryButton, opacity: mode === 'light' ? 0.05 : 0.02, transform: [{ scale: 1.5 }] }} />
      <View style={{ position: 'absolute', bottom: '-10%', right: '-20%', width: 300, height: 300, borderRadius: 150, backgroundColor: tokens.dangerButton || tokens.primaryButton, opacity: mode === 'light' ? 0.05 : 0.02, transform: [{ scale: 1.2 }] }} />

      <Screen>
        <View style={{ flex: 1, justifyContent: 'flex-end', paddingTop: 60 }}>
          <View style={{ paddingHorizontal: 10, paddingBottom: 40 }}>
            <View style={{ gap: 6, marginBottom: 32, alignItems: 'center' }}>
              <Text style={{ fontFamily: tokens.fontMonoStrong, fontSize: 32, fontWeight: "700", color: tokens.text, letterSpacing: 4, textAlign: 'center' }}>
                FLAUDE
              </Text>
              <Text style={{ textAlign: "center", color: tokens.textMuted, fontFamily: tokens.fontProse, fontSize: 16 }}>
                Secure, terminal-first client.
              </Text>
            </View>

            <View style={{ 
              backgroundColor: mode === 'light' ? 'rgba(255, 255, 255, 0.75)' : 'rgba(30, 41, 59, 0.7)',
              borderColor: tokens.border,
              borderWidth: 1,
              borderRadius: 32,
              padding: 24,
              overflow: 'hidden',
              shadowColor: tokens.mode === "light" ? "#000" : "#fff",
              shadowOffset: { width: 0, height: 12 },
              shadowOpacity: tokens.mode === "light" ? 0.08 : 0.03,
              shadowRadius: 30,
              elevation: 4,
            }}>
              <View style={{ gap: 24 }}>
                <View style={{ gap: 8, alignItems: 'center' }}>
                  <InlineRow>
                    <Pill tone="primary">Invite-only beta</Pill>
                  </InlineRow>
                </View>

                {visibleSessionNotice ? (
                  <View style={{ backgroundColor: tokens.pillWarningBg, padding: 12, borderRadius: 12, borderColor: tokens.pillWarningBorder, borderWidth: 1 }}>
                    <Text style={{ color: tokens.pillWarningText, fontFamily: tokens.fontStrong, fontWeight: "600", textAlign: 'center' }}>
                      {visibleSessionNotice}
                    </Text>
                  </View>
                ) : null}
                {visibleError ? (
                  <View style={{ backgroundColor: tokens.pillDangerBg, padding: 12, borderRadius: 12, borderColor: tokens.pillDangerBorder, borderWidth: 1 }}>
                    <Text style={{ color: tokens.pillDangerText, fontFamily: tokens.fontStrong, fontWeight: "600", textAlign: 'center' }}>
                      {visibleError}
                    </Text>
                  </View>
                ) : null}

                <View style={{ gap: 14 }}>
                  {authMode === "register" ? (
                    <Field
                      onChangeText={setName}
                      value={name}
                      placeholder="Full name"
                      placeholderTextColor={tokens.textMuted}
                      style={{
                        backgroundColor: tokens.cardSubtle,
                        borderColor: tokens.border,
                        borderRadius: 16,
                        borderWidth: 1,
                        color: tokens.text,
                        fontFamily: tokens.fontProse,
                        fontSize: 17,
                        minHeight: 54,
                        paddingHorizontal: 20,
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
                      borderRadius: 16,
                      borderWidth: 1,
                      color: tokens.text,
                      fontFamily: tokens.fontProse,
                      fontSize: 17,
                      minHeight: 54,
                      paddingHorizontal: 20,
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
                      borderRadius: 16,
                      borderWidth: 1,
                      color: tokens.text,
                      fontFamily: tokens.fontProse,
                      fontSize: 17,
                      minHeight: 54,
                      paddingHorizontal: 20,
                    }}
                  />
                </View>

                <View style={{ gap: 20, marginTop: 4 }}>
                  <Pressable
                    onPress={() => void submit()}
                    style={({ pressed }) => ({
                      alignItems: "center",
                      backgroundColor: tokens.primaryButton,
                      borderRadius: 20,
                      justifyContent: "center",
                      minHeight: 56,
                      opacity: pressed ? 0.8 : 1,
                      shadowColor: tokens.primaryButton,
                      shadowOffset: { width: 0, height: 8 },
                      shadowOpacity: tokens.mode === "light" ? 0.25 : 0,
                      shadowRadius: 16,
                      elevation: 4,
                    })}
                  >
                    <Text
                      style={{
                        color: tokens.primaryButtonText,
                        fontFamily: tokens.fontStrong,
                        fontSize: 17,
                        fontWeight: "700",
                        letterSpacing: 0.5,
                      }}
                    >
                      {pending ? "Please wait..." : authMode === "login" ? "Sign In" : "Create Account"}
                    </Text>
                  </Pressable>

                  <View style={{ alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 32 }}>
                    <Text
                      onPress={() => setAuthMode(authMode === "login" ? "register" : "login")}
                      style={{ color: tokens.textMuted, fontFamily: tokens.fontStrong, fontSize: 14, fontWeight: "600" }}
                    >
                      {authMode === "login" ? "Create Account" : "Sign in instead"}
                    </Text>
                    <Text
                      onPress={() => setShowAdvanced((current) => !current)}
                      style={{ color: tokens.textMuted, fontFamily: tokens.fontStrong, fontSize: 14, fontWeight: "600" }}
                    >
                      {showAdvanced ? "Hide settings" : "Connection settings"}
                    </Text>
                  </View>
                </View>

                {showAdvanced ? (
                  <View
                    style={{
                      backgroundColor: tokens.card,
                      borderColor: tokens.border,
                      borderRadius: 20,
                      borderWidth: 1,
                      gap: 12,
                      marginTop: 8,
                      padding: 20,
                    }}
                  >
                    <Text style={{ color: tokens.text, fontFamily: tokens.fontStrong, fontSize: 16 }}>Connection settings</Text>
                    <Text style={{ color: tokens.textMuted, fontFamily: tokens.fontMono, fontSize: 12 }}>Device: {deviceId}</Text>
                    <Field
                      autoCapitalize="none"
                      onChangeText={setApiBaseUrl}
                      value={apiBaseUrl}
                      placeholderTextColor={tokens.textMuted}
                      style={{
                        backgroundColor: tokens.cardSubtle,
                        borderColor: tokens.border,
                        borderRadius: 14,
                        borderWidth: 1,
                        color: tokens.text,
                        fontFamily: tokens.fontMono,
                        fontSize: 15,
                        minHeight: 52,
                        paddingHorizontal: 16,
                      }}
                    />
                  </View>
                ) : null}
              </View>
            </View>
          </View>
        </View>
      </Screen>
    </View>
  );
}
