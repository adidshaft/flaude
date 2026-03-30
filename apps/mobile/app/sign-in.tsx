import { useState } from "react";
import { router } from "expo-router";
import { ActivityIndicator, Text } from "react-native";
import { Card, Field, Label, Screen, SectionTitle, ActionButton, InlineRow, Pill } from "../src/components/primitives";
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
          <Pill>{deviceId}</Pill>
        </InlineRow>
        <Label>API base URL</Label>
        <Field autoCapitalize="none" onChangeText={setApiBaseUrl} value={apiBaseUrl} />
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
        {pending ? <ActivityIndicator color="#b0522f" /> : null}
      </Card>
    </Screen>
  );
}
