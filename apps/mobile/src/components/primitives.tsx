import type { PropsWithChildren, ReactNode } from "react";
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

export function Screen({ children }: PropsWithChildren) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scroll}>{children}</ScrollView>
    </SafeAreaView>
  );
}

export function Card({ children }: PropsWithChildren) {
  return <View style={styles.card}>{children}</View>;
}

export function SectionTitle({ eyebrow, title, detail }: { detail?: string; eyebrow?: string; title: string }) {
  return (
    <View style={styles.section}>
      {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
      <Text style={styles.title}>{title}</Text>
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
    </View>
  );
}

export function Label({ children }: PropsWithChildren) {
  return <Text style={styles.label}>{children}</Text>;
}

export function Field(props: React.ComponentProps<typeof TextInput>) {
  return <TextInput placeholderTextColor="#8e7664" style={styles.input} {...props} />;
}

export function ActionButton({
  children,
  disabled,
  onPress,
  tone = "primary",
}: PropsWithChildren<{ disabled?: boolean; onPress?: () => void; tone?: "primary" | "secondary" | "danger" }>) {
  return (
    <Pressable
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        tone === "secondary" ? styles.buttonSecondary : null,
        tone === "danger" ? styles.buttonDanger : null,
        pressed && !disabled ? { opacity: 0.8 } : null,
        disabled ? styles.buttonDisabled : null,
      ]}
    >
      <Text style={styles.buttonText}>{children}</Text>
    </Pressable>
  );
}

export function Pill({ children }: PropsWithChildren) {
  return (
    <View style={styles.pill}>
      <Text style={styles.pillText}>{children}</Text>
    </View>
  );
}

export function InlineRow({ children }: PropsWithChildren) {
  return <View style={styles.inlineRow}>{children}</View>;
}

export function Muted({ children }: PropsWithChildren) {
  return <Text style={styles.detail}>{children}</Text>;
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f5efea",
  },
  scroll: {
    gap: 16,
    padding: 18,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: "#fffaf5",
    borderColor: "#ead8ca",
    borderRadius: 24,
    borderWidth: 1,
    gap: 12,
    padding: 16,
  },
  section: {
    gap: 6,
  },
  eyebrow: {
    color: "#8b5a3c",
    fontSize: 12,
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  title: {
    color: "#1f1a17",
    fontSize: 28,
    fontWeight: "700",
  },
  detail: {
    color: "#63584d",
    fontSize: 15,
    lineHeight: 22,
  },
  label: {
    color: "#3d322a",
    fontSize: 13,
    fontWeight: "600",
  },
  input: {
    backgroundColor: "#fff",
    borderColor: "#d6b7a0",
    borderRadius: 16,
    borderWidth: 1,
    color: "#201714",
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  button: {
    alignItems: "center",
    backgroundColor: "#b0522f",
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  buttonSecondary: {
    backgroundColor: "#8a7867",
  },
  buttonDanger: {
    backgroundColor: "#8c2f2f",
  },
  buttonText: {
    color: "#fff9f4",
    fontSize: 15,
    fontWeight: "700",
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  pill: {
    alignSelf: "flex-start",
    backgroundColor: "#efe0d2",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  pillText: {
    color: "#7f4e33",
    fontSize: 12,
    fontWeight: "600",
  },
  inlineRow: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
});
