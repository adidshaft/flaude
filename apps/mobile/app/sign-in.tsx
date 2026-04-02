import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Google from "expo-auth-session/providers/google";
import * as WebBrowser from "expo-web-browser";
import { Linking, Platform, Pressable, Text, View } from "react-native";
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
import { api, createNonce } from "../src/lib/api";
import { trackActivationCheckpoint } from "../src/lib/activation-events";
import { getAuthLegalLinks, getAuthMethodLabel, getAuthProviderButtonLabel, getAuthProviderSummary } from "../src/lib/auth";
import {
  getActivationCopy,
  getByokPrimer,
  getOnboardingPrimer,
  pickPreferredWorkspaceId,
} from "../src/lib/onboarding";
import { useSessionStore } from "../src/state/session";

WebBrowser.maybeCompleteAuthSession();

const IS_DEV = typeof __DEV__ !== "undefined" && __DEV__;
const DEFAULT_EMAIL = IS_DEV ? "demo@flaude.app" : "";
const DEFAULT_NAME = IS_DEV ? "Flaude Builder" : "";
const DEFAULT_PASSWORD = IS_DEV ? "mobile-first" : "";
const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || undefined;
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() || undefined;
const GOOGLE_ANDROID_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID?.trim() || undefined;
const GOOGLE_EXPO_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_EXPO_CLIENT_ID?.trim() || undefined;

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

function buildDisplayNameFromAppleName(fullName: AppleAuthentication.AppleAuthenticationFullName | null) {
  if (!fullName) {
    return null;
  }

  const displayName = [fullName.givenName, fullName.familyName].filter(Boolean).join(" ").trim();
  return displayName.length > 0 ? displayName : null;
}

export default function SignInScreen() {
  const { tokens, mode } = useThemeStyles();
  const deviceId = useSessionStore((state) => state.deviceId);
  const authMethod = useSessionStore((state) => state.authMethod);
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
  const [pendingProvider, setPendingProvider] = useState<"apple" | "google" | "password" | null>(null);
  const [appleAvailable, setAppleAvailable] = useState<boolean | null>(null);
  const [googleNonce] = useState(() => createNonce("google"));

  const authProvidersQuery = useQuery({
    queryFn: () => api.fetchAuthProviders(),
    queryKey: ["auth-providers"],
    retry: false,
    staleTime: 30_000,
  });

  const googleConfig = useMemo(
    () => ({
      androidClientId: GOOGLE_ANDROID_CLIENT_ID,
      clientId: GOOGLE_IOS_CLIENT_ID ?? GOOGLE_ANDROID_CLIENT_ID ?? GOOGLE_WEB_CLIENT_ID ?? "google-sign-in-disabled",
      expoClientId: GOOGLE_EXPO_CLIENT_ID,
      iosClientId: GOOGLE_IOS_CLIENT_ID,
      nonce: googleNonce,
      scopes: ["openid", "profile", "email"],
      webClientId: GOOGLE_WEB_CLIENT_ID,
    }),
    [googleNonce],
  );
  const [googleRequest, googleResponse, promptGoogleAsync] = Google.useIdTokenAuthRequest(googleConfig);

  const visibleSessionNotice = isAuthMessage(sessionNotice) ? sessionNotice : null;
  const visibleError = error;
  const legalLinks = getAuthLegalLinks();
  const providerSupport = authProvidersQuery.data?.providers ?? null;
  const providerAuthReady = Boolean(authProvidersQuery.data);
  const appleButtonDisabled =
    Boolean(pendingProvider) ||
    Platform.OS !== "ios" ||
    appleAvailable !== true ||
    !providerAuthReady ||
    providerSupport?.apple.available === false;
  const googleButtonDisabled =
    Boolean(pendingProvider) ||
    !providerAuthReady ||
    !googleRequest ||
    providerSupport?.google.available === false ||
    (!GOOGLE_WEB_CLIENT_ID && !GOOGLE_IOS_CLIENT_ID && !GOOGLE_ANDROID_CLIENT_ID && !GOOGLE_EXPO_CLIENT_ID);
  const authProviderNotice = authProvidersQuery.isError
    ? "Apple and Google sign-in could not be loaded right now. Continue with email and password for this invited beta account."
    : providerAuthReady && !providerSupport?.apple.available && !providerSupport?.google.available
      ? "Apple and Google sign-in are only available after backend provider auth is configured for this build. Email and password remain available for invited beta access."
      : null;

  useEffect(() => {
    if (!sessionNotice) {
      return;
    }
    if (!isAuthMessage(sessionNotice)) {
      setSessionNotice(null);
    }
  }, [sessionNotice, setSessionNotice]);

  useEffect(() => {
    let cancelled = false;
    void AppleAuthentication.isAvailableAsync()
      .then((available) => {
        if (!cancelled) {
          setAppleAvailable(available);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAppleAvailable(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (googleResponse?.type !== "success") {
      return;
    }

    const identityToken = googleResponse.authentication?.idToken ?? googleResponse.params?.id_token ?? null;
    if (!identityToken) {
      setError("Google sign-in did not return an identity token.");
      return;
    }

    void submitSocialAuth("google", identityToken, null, googleNonce);
  }, [googleResponse]);

  async function finalizeSignIn(
    response: Awaited<ReturnType<typeof api.login>> | Awaited<ReturnType<typeof api.loginWithApple>> | Awaited<ReturnType<typeof api.loginWithGoogle>>,
    authMethod: "password" | "apple" | "google",
    detail: string,
  ) {
    const preferredWorkspaceId = pickPreferredWorkspaceId(response.workspaces, response.currentWorkspaceId);

    setSessionNotice(null);
    await setSession(response.tokens, {
      authMethod,
      currentWorkspaceId: preferredWorkspaceId,
      user: response.user,
      workspaces: response.workspaces,
    });
    setAuthMethod(authMethod);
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
      setPendingProvider("password");
      setError(null);
      const response =
        authMode === "login"
          ? await api.login({ deviceId, email, password })
          : await api.register({ deviceId, email, name, password });
      await finalizeSignIn(
        response,
        "password",
        authMode === "login"
          ? "Returned invited beta user signed in with email and password."
          : "Invited beta user created an account with email and password.",
      );
    } catch (submissionError) {
      if (IS_DEV) {
        console.debug("[sign-in] password auth failed", submissionError);
      }
      setError(submissionError instanceof Error ? submissionError.message : "Sign-in failed.");
    } finally {
      setPending(false);
      setPendingProvider(null);
    }
  }

  async function submitSocialAuth(
    provider: "apple" | "google",
    identityToken: string,
    displayName?: string | null,
    nonce?: string | null,
  ) {
    try {
      setPending(true);
      setPendingProvider(provider);
      setError(null);
      const response =
        provider === "apple"
          ? await api.loginWithApple({
              deviceId,
              displayName: displayName ?? null,
              identityToken,
              nonce,
            })
          : await api.loginWithGoogle({
              deviceId,
              displayName: displayName ?? null,
              identityToken,
              nonce,
            });

      await finalizeSignIn(
        response,
        provider,
        provider === "apple"
          ? "Signed in with Apple and opened the invited workspace."
          : "Signed in with Google and opened the invited workspace.",
      );
    } catch (submissionError) {
      if (IS_DEV) {
        console.debug("[sign-in] social auth failed", provider, submissionError);
      }

      const message =
        submissionError instanceof Error && submissionError.message.trim().length > 0
          ? submissionError.message
          : "Social sign-in failed.";
      setError(message);
    } finally {
      setPending(false);
      setPendingProvider(null);
    }
  }

  async function submitAppleAuth() {
    if (appleButtonDisabled) {
      setError(providerSupport?.apple.reason ?? authProviderNotice ?? "Apple sign-in is unavailable right now.");
      return;
    }

    try {
      setPendingProvider("apple");
      setError(null);
      const appleNonce = createNonce("apple");
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        ],
        nonce: appleNonce,
      });

      if (!credential.identityToken) {
        throw new Error("Apple did not return an identity token.");
      }

      await submitSocialAuth(
        "apple",
        credential.identityToken,
        buildDisplayNameFromAppleName(credential.fullName),
        appleNonce,
      );
    } catch (submissionError) {
      if (IS_DEV) {
        console.debug("[sign-in] apple auth failed", submissionError);
      }

      if (
        submissionError &&
        typeof submissionError === "object" &&
        "code" in submissionError &&
        (submissionError as { code?: string }).code === "ERR_REQUEST_CANCELED"
      ) {
        return;
      }

      setError(submissionError instanceof Error ? submissionError.message : "Apple sign-in failed.");
    } finally {
      setPendingProvider(null);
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
                    <Pill tone="neutral">{getAuthMethodLabel(authMethod)}</Pill>
                  </InlineRow>
                  <Muted>{getAuthProviderSummary(authMethod)}</Muted>
                </View>

                {visibleSessionNotice ? (
                  <NoticeCard title="Session note" tone="warning">
                    {visibleSessionNotice}
                  </NoticeCard>
                ) : null}
                {visibleError ? (
                  <NoticeCard title="Sign-in failed" tone="danger">
                    {visibleError}
                  </NoticeCard>
                ) : null}
                {authProviderNotice ? (
                  <NoticeCard title="Provider auth not connected" tone="warning">
                    {authProviderNotice}
                  </NoticeCard>
                ) : null}

                <View style={{ gap: 10 }}>
                  <ActionButton
                    disabled={appleButtonDisabled || pending}
                    onPress={() => void submitAppleAuth()}
                    tone="secondary"
                  >
                    {pendingProvider === "apple" ? "Opening Apple..." : getAuthProviderButtonLabel("apple")}
                  </ActionButton>
                  <ActionButton
                    disabled={googleButtonDisabled || pending}
                    onPress={async () => {
                      setPendingProvider("google");
                      try {
                        const promptResult = await promptGoogleAsync();
                        if (promptResult?.type !== "success") {
                          setPendingProvider(null);
                        }
                      } catch (promptError) {
                        setPendingProvider(null);
                        if (IS_DEV) {
                          console.debug("[sign-in] google prompt failed", promptError);
                        }
                        setError(promptError instanceof Error ? promptError.message : "Google sign-in failed.");
                      }
                    }}
                    tone="secondary"
                  >
                    {pendingProvider === "google" ? "Opening Google..." : getAuthProviderButtonLabel("google")}
                  </ActionButton>

                  <InlineRow>
                    <Pill tone={providerSupport?.apple.available ? "success" : "warning"}>
                      {providerSupport?.apple.label ?? "Sign in with Apple"}
                    </Pill>
                    <Pill tone={providerSupport?.google.available ? "success" : "warning"}>
                      {providerSupport?.google.label ?? "Google Sign-In"}
                    </Pill>
                  </InlineRow>
                  <Muted>
                    If a provider is unavailable in this build, continue with email and password below. Apple remains
                    visible on iPhone and iPad whenever third-party sign-in is offered.
                  </Muted>
                </View>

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
                  {pending ? "Please wait..." : authMode === "login" ? "Sign In" : "Create Account"}
                </ActionButton>

                <ActionButton
                  disabled={pending}
                  onPress={() => setAuthMode(authMode === "login" ? "register" : "login")}
                  tone="ghost"
                >
                  {authMode === "login" ? "Create Account" : "Sign in instead"}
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
                  <ActionButton onPress={() => setApiBaseUrl("http://127.0.0.1:3000")} size="compact" tone="secondary">
                    Reset local API
                  </ActionButton>
                </Card>
              ) : null}
            </View>
          </View>
        </View>
      </Screen>
    </View>
  );
}
