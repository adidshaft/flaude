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
  const onboardingPrimer = getOnboardingPrimer();
  const byokPrimer = getByokPrimer();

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
      const preferredWorkspaceId = pickPreferredWorkspaceId(
        response.workspaces,
        response.currentWorkspaceId,
      );

      if (IS_DEV) {
        console.info("[sign-in] success", {
          sessionId: response.tokens.sessionId,
          workspaceCount: response.workspaces.length,
          workspaceId: preferredWorkspaceId,
        });
      }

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
          mode === "login"
            ? "Returned invited beta user signed in."
            : "Invited beta user created an account.",
        surface: "SignIn",
        workspaceId: preferredWorkspaceId,
      });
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
      <View style={{ gap: 20, paddingTop: 12 }}>
        <View style={{ gap: 14 }}>
          <InlineRow>
            <Pill tone="primary">Invite-only beta</Pill>
            <Pill tone="neutral">BYOK-first</Pill>
          </InlineRow>
          <SectionTitle
            eyebrow="Flaude"
            title="Open the workspace."
            detail="This is a mobile workspace companion, not a generic shell. Sign in to reach the active workspace, then start in Chat and use More for BYOK and launch posture."
          />
          <Card compact variant="subtle">
            <Heading level={3}>What to expect</Heading>
            <Muted>
              The launch stays calm on purpose: invite-only access, workspace-scoped work, and billing changes outside the app.
            </Muted>
            <Divider />
            {onboardingPrimer.map((item) => (
              <ListRow key={item.title} title={item.title} detail={item.detail} />
            ))}
            <Divider />
            <ListRow title={byokPrimer.title} detail={byokPrimer.detail} />
          </Card>
          <Card compact variant="subtle">
            <Heading level={3}>Workspace activation</Heading>
            <Muted>{getActivationCopy({ currentWorkspaceId: null, workspaces: [] }).detail}</Muted>
          </Card>
        </View>

        <View style={{ gap: 24 }}>
          {visibleSessionNotice ? (
            <Text
              style={{
                color: tokens.pillWarningText,
                fontFamily: tokens.fontStrong,
                fontWeight: "600",
                paddingHorizontal: 4,
              }}
            >
              {visibleSessionNotice}
            </Text>
          ) : null}
          {visibleError ? (
            <Text
              style={{
                color: tokens.pillDangerText,
                fontFamily: tokens.fontStrong,
                fontWeight: "600",
                paddingHorizontal: 4,
              }}
            >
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
                  borderRadius: 16,
                  borderWidth: 1,
                  color: tokens.text,
                  fontFamily: tokens.fontProse,
                  fontSize: 17,
                  minHeight: 60,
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
                minHeight: 60,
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
                minHeight: 60,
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

            <View style={{ alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 32 }}>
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
                borderRadius: 20,
                borderWidth: 1,
                gap: 12,
                marginTop: 8,
                padding: 20,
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
    </Screen>
  );
}
