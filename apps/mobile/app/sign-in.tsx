import { useState } from "react";
import { router } from "expo-router";
import { ActivityIndicator, Text } from "react-native";
import { ActionButton, Card, Field, HeadingText, InlineRow, Label, MonoText, Muted, Pill, Screen, SectionTitle } from "../src/components/primitives";
import { api } from "../src/lib/api";
import { useSessionStore } from "../src/state/session";

export default function SignInScreen() {
  const deviceId = useSessionStore((state) => state.deviceId);
  const setApiBaseUrl = useSessionStore((state) => state.setApiBaseUrl);
  const setSession = useSessionStore((state) => state.setSession);
  const setUser = useSessionStore((state) => state.setUser);
  const apiBaseUrl = useSessionStore((state) => state.apiBaseUrl);

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("demo@flaude.app");
  const [name, setName] = useState("Flaude Builder");
  const [password, setPassword] = useState("mobile-first");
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
      <SectionTitle
        eyebrow="Flaude"
        title="Cloud coding from your phone"
        detail="Choose models, run cloud-side jobs, track spend, and keep the dangerous parts fenced in."
      />

      <Card>
        <InlineRow>
          <Pill>{mode === "login" ? "Sign in" : "Register"}</Pill>
          <Pill tone={showAdvanced ? "warning" : "neutral"}>{showAdvanced ? "Advanced visible" : "Advanced hidden"}</Pill>
        </InlineRow>
        <HeadingText>Access your workspace</HeadingText>
        <Muted>Keep the primary sign-in flow light. Connection details and device identity are still available when you need them.</Muted>
        <Label>Email</Label>
        <Field autoCapitalize="none" keyboardType="email-address" onChangeText={setEmail} value={email} />
        {mode === "register" ? (
          <>
            <Label>Name</Label>
            <Field onChangeText={setName} value={name} />
          </>
        ) : null}
        <Label>Password</Label>
        <Field onChangeText={setPassword} secureTextEntry value={password} />
        {error ? <Text style={{ color: "#8c2f2f" }}>{error}</Text> : null}
        <ActionButton onPress={() => void submit()}>
          {pending ? "Working..." : mode === "login" ? "Sign In" : "Create Account"}
        </ActionButton>
        <ActionButton onPress={() => setMode(mode === "login" ? "register" : "login")} tone="secondary">
          {mode === "login" ? "Need an account?" : "Already have an account?"}
        </ActionButton>
        <ActionButton onPress={() => setShowAdvanced((current) => !current)} size="compact" tone="secondary">
          {showAdvanced ? "Hide connection settings" : "Show connection settings"}
        </ActionButton>
        {showAdvanced ? (
          <Card dense variant="muted">
            <Label>API base URL</Label>
            <Field autoCapitalize="none" onChangeText={setApiBaseUrl} value={apiBaseUrl} />
            <Label>Device</Label>
            <MonoText>{deviceId}</MonoText>
          </Card>
        ) : null}
        {pending ? <ActivityIndicator color="#b0522f" /> : null}
      </Card>
    </Screen>
  );
}
