import { useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import * as ExpoLinking from "expo-linking";
import { Linking, Pressable, Text, View } from "react-native";
import {
  ActionButton,
  Card,
  Field,
  Heading,
  InlineRow,
  Muted,
  NoticeCard,
  Pill,
  Screen,
  SectionTitle,
  useThemeStyles,
} from "../src/components/primitives";
import { api } from "../src/lib/api";
import { trackActivationCheckpoint } from "../src/lib/activation-events";
import { getAuthLegalLinks, getAuthPostureSummary } from "../src/lib/auth";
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
    normalizedValue.includes("invite")
  );
}

function resolveLanApiBaseUrl() {
  try {
    const appUrl = ExpoLinking.createURL("/");
    const hostMatch = appUrl.match(/^[a-z]+:\/\/([^/:?#]+)(?::\d+)?/i);
    const host = hostMatch?.[1];
    if (!host || host === "127.0.0.1" || host === "localhost") {
      return null;
    }
    return `http://${host}:3000`;
  } catch {
    return null;
  }
}

export default function SignInScreen() {
  const { tokens, mode } = useThemeStyles();
  const deviceId = useSessionStore((state) => state.deviceId);
  const availableWorkspaces = useSessionStore((state) => state.availableWorkspaces);
  const currentWorkspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const setApiBaseUrl = useSessionStore((state) => state.setApiBaseUrl);
  const setAuthMethod = useSessionStore((state) => state.setAuthMethod);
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

  const visibleSessionNotice = isAuthMessage(sessionNotice) ? sessionNotice : null;
  const legalLinks = getAuthLegalLinks(apiBaseUrl);
  const authPostureSummary = getAuthPostureSummary(null);
  const lanApiBaseUrl = useMemo(resolveLanApiBaseUrl, []);
  const usingLoopbackApi = apiBaseUrl.includes("127.0.0.1") || apiBaseUrl.includes("localhost");

  useEffect(() => {
    if (!sessionNotice) {
      return;
    }

    if (!isAuthMessage(sessionNotice)) {
      setSessionNotice(null);
    }
  }, [sessionNotice, setSessionNotice]);

  async function finalizeSignIn(
    response: Awaited<ReturnType<typeof api.login>>,
    detail: string,
  ) {
    const preferredWorkspaceId = pickPreferredWorkspaceId(response.workspaces, response.currentWorkspaceId);

    setSessionNotice(null);
    await setSession(response.tokens, {
      authMethod: "password",
      currentWorkspaceId: preferredWorkspaceId,
      user: response.user,
      workspaces: response.workspaces,
    });
    setAuthMethod("password");
    setUser(response.user);
    await trackActivationCheckpoint({
      checkpoint: "auth.signed_in",
      detail,
      surface: "SignIn",
      workspaceId: preferredWorkspaceId,
    });
    router.replace("/(tabs)");
  }

  async function submitPasswordAuth() {
    try {
      setPending(true);
      setError(null);

      const response =
        authMode === "login"
          ? await api.login({ deviceId, email, password })
          : await api.register({ deviceId, email, name, password });

      await finalizeSignIn(
        response,
        authMode === "login"
          ? "Returned invited beta user signed in with email and password."
          : "Invited beta user created an account with email and password.",
      );
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : "Sign-in failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: tokens.background }}>
      <View
        style={{
          backgroundColor: tokens.primaryButton,
          borderRadius: 999,
          height: 240,
          left: -96,
          opacity: mode === "light" ? 0.05 : 0.04,
          position: "absolute",
          top: -90,
          width: 240,
        }}
      />
      <View
        style={{
          backgroundColor: tokens.dangerButton || tokens.primaryButton,
          borderRadius: 999,
          bottom: -120,
          height: 260,
          opacity: mode === "light" ? 0.045 : 0.03,
          position: "absolute",
          right: -100,
          width: 260,
        }}
      />

      <Screen>
        <View style={{ flex: 1, justifyContent: "flex-end", paddingTop: 52 }}>
          <View style={{ paddingHorizontal: 10, paddingBottom: 32 }}>
            <View style={{ alignItems: "center", gap: 8, marginBottom: 28 }}>
              <Text
                style={{
                  color: tokens.text,
                  fontFamily: tokens.fontMonoStrong,
                  fontSize: 30,
                  fontWeight: "700",
                  letterSpacing: 4,
                  textAlign: "center",
                }}
              >
                FLAUDE
              </Text>
              <Text style={{ color: tokens.textMuted, fontFamily: tokens.fontProse, fontSize: 15, textAlign: "center" }}>
                Mobile workspace companion for invited beta teams.
              </Text>
            </View>

            <Card compact variant="raised">
              <View style={{ gap: 22 }}>
                <View style={{ alignItems: "center", gap: 8 }}>
                  <InlineRow>
                    <Pill tone="primary">Invite-only beta</Pill>
                    <Pill tone="neutral">Email/password only</Pill>
                  </InlineRow>
                  <Muted>{authPostureSummary}</Muted>
                </View>

                {visibleSessionNotice ? (
                  <NoticeCard title="Session note" tone="warning">
                    {visibleSessionNotice}
                  </NoticeCard>
                ) : null}
                {error ? (
                  <NoticeCard title="Sign-in failed" tone="danger">
                    {error}
                  </NoticeCard>
                ) : null}
                {usingLoopbackApi ? (
                  <NoticeCard title="Phone setup hint" tone="warning">
                    If you are on a physical device, set API base to your Mac Wi-Fi IP before signing in.
                  </NoticeCard>
                ) : null}

                <NoticeCard title="Email access" tone="neutral">
                  Email and password are the supported invited-beta access path.
                </NoticeCard>

                <View style={{ gap: 14 }}>
                  {authMode === "register" ? (
                    <Field
                      onChangeText={setName}
                      value={name}
                      placeholder="Full name"
                      placeholderTextColor={tokens.textMuted}
                    />
                  ) : null}
                  <Field
                    autoCapitalize="none"
                    keyboardType="email-address"
                    onChangeText={setEmail}
                    value={email}
                    placeholder="Email address"
                    placeholderTextColor={tokens.textMuted}
                  />
                  <Field
                    onChangeText={setPassword}
                    secureTextEntry
                    value={password}
                    placeholder="Password"
                    placeholderTextColor={tokens.textMuted}
                  />
                </View>

                <ActionButton disabled={pending} onPress={() => void submitPasswordAuth()}>
                  {pending ? "Please wait..." : authMode === "login" ? "Sign In" : "Create Invited Account"}
                </ActionButton>

                <ActionButton
                  disabled={pending}
                  onPress={() => setAuthMode(authMode === "login" ? "register" : "login")}
                  tone="ghost"
                >
                  {authMode === "login" ? "Create invited account" : "Sign in instead"}
                </ActionButton>

                <View style={{ gap: 8 }}>
                  <Text
                    style={{
                      color: tokens.textMuted,
                      fontFamily: tokens.fontStrong,
                      fontSize: 12,
                      letterSpacing: 0.3,
                      textTransform: "uppercase",
                    }}
                  >
                    Legal
                  </Text>
                  <InlineRow>
                    {legalLinks.map((link) => (
                      <Pressable key={link.label} onPress={() => void Linking.openURL(link.url)}>
                        <Text
                          style={{
                            color: tokens.primaryButton,
                            fontFamily: tokens.fontStrong,
                            fontSize: 14,
                            fontWeight: "600",
                          }}
                        >
                          {link.label}
                        </Text>
                      </Pressable>
                    ))}
                  </InlineRow>
                </View>
              </View>
            </Card>

            <View style={{ gap: 12, marginTop: 18 }}>
              <SectionTitle eyebrow="Onboarding" title="What to expect" />
              <View style={{ gap: 10 }}>
                {getOnboardingPrimer().map((item) => (
                  <Card compact key={item.title} variant="subtle">
                    <Heading level={3}>{item.title}</Heading>
                    <Muted>{item.detail}</Muted>
                  </Card>
                ))}
              </View>

              <Card compact variant="subtle">
                <Heading level={3}>{getByokPrimer().title}</Heading>
                <Muted>{getByokPrimer().detail}</Muted>
              </Card>

              <Card compact variant="subtle">
                <Heading level={3}>Workspace activation</Heading>
                <Muted>
                  {getActivationCopy({
                    currentWorkspaceId,
                    workspaces: availableWorkspaces,
                  }).detail}
                </Muted>
              </Card>

              {IS_DEV ? (
                <Card compact variant="subtle">
                  <Heading level={3}>Connection settings</Heading>
                  <Muted>API base: {apiBaseUrl}</Muted>
                  <InlineRow>
                    <ActionButton onPress={() => setApiBaseUrl("http://127.0.0.1:3000")} size="compact" tone="secondary">
                      Use localhost
                    </ActionButton>
                    {lanApiBaseUrl ? (
                      <ActionButton onPress={() => setApiBaseUrl(lanApiBaseUrl)} size="compact" tone="secondary">
                        Use Wi-Fi API
                      </ActionButton>
                    ) : null}
                  </InlineRow>
                  {lanApiBaseUrl ? <Muted>Detected Wi-Fi API: {lanApiBaseUrl}</Muted> : null}
                </Card>
              ) : null}
            </View>
          </View>
        </View>
      </Screen>
    </View>
  );
}
