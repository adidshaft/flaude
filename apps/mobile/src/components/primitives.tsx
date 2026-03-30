import type { PropsWithChildren, ReactNode } from "react";
import {
  type DimensionValue,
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

type Tone = "danger" | "neutral" | "primary" | "success" | "warning";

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

export function Pill({ children, tone = "neutral" }: PropsWithChildren<{ tone?: Tone }>) {
  const theme = pillThemes[tone];
  return (
    <View style={[styles.pill, { backgroundColor: theme.background, borderColor: theme.border }]}>
      <Text style={[styles.pillText, { color: theme.text }]}>{children}</Text>
    </View>
  );
}

export function MetricGrid({ children }: PropsWithChildren) {
  return <View style={styles.metricGrid}>{children}</View>;
}

export function MetricCard({
  detail,
  label,
  tone = "neutral",
  value,
}: {
  detail?: ReactNode;
  label: string;
  tone?: Tone;
  value: ReactNode;
}) {
  const theme = metricThemes[tone];
  return (
    <View style={[styles.metricCard, { borderColor: theme.border, backgroundColor: theme.background }]}>
      <Text style={[styles.metricLabel, { color: theme.label }]}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
      {detail ? <Text style={styles.metricDetail}>{detail}</Text> : null}
    </View>
  );
}

export function ProgressBar({
  detail,
  label,
  tone = "primary",
  value,
}: {
  detail?: ReactNode;
  label: string;
  tone?: Tone;
  value: number;
}) {
  const theme = progressThemes[tone];
  const width = `${Math.max(0, Math.min(100, value * 100))}%` as DimensionValue;
  return (
    <View style={styles.progressBlock}>
      <View style={styles.progressHeader}>
        <Text style={styles.progressLabel}>{label}</Text>
        {detail ? <Text style={styles.progressDetail}>{detail}</Text> : null}
      </View>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { backgroundColor: theme.fill, width }]} />
      </View>
    </View>
  );
}

export function Divider() {
  return <View style={styles.divider} />;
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
    borderColor: "#dac8ba",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  pillText: {
    fontSize: 12,
    fontWeight: "600",
  },
  metricGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  metricCard: {
    borderRadius: 18,
    borderWidth: 1,
    flexGrow: 1,
    flexBasis: 140,
    gap: 6,
    minWidth: 140,
    padding: 14,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  metricValue: {
    color: "#1f1a17",
    fontSize: 22,
    fontWeight: "700",
  },
  metricDetail: {
    color: "#63584d",
    fontSize: 13,
    lineHeight: 19,
  },
  progressBlock: {
    gap: 8,
  },
  progressHeader: {
    alignItems: "flex-start",
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 8,
  },
  progressLabel: {
    color: "#3d322a",
    fontSize: 13,
    fontWeight: "700",
  },
  progressDetail: {
    color: "#63584d",
    fontSize: 12,
  },
  progressTrack: {
    backgroundColor: "#f1e4d8",
    borderRadius: 999,
    height: 10,
    overflow: "hidden",
  },
  progressFill: {
    borderRadius: 999,
    height: "100%",
  },
  divider: {
    backgroundColor: "#ead8ca",
    height: StyleSheet.hairlineWidth,
    width: "100%",
  },
  inlineRow: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
});

const pillThemes: Record<Tone, { background: string; border: string; text: string }> = {
  danger: { background: "#f7e4e4", border: "#e0b8b8", text: "#8c2f2f" },
  neutral: { background: "#efe0d2", border: "#dac8ba", text: "#7f4e33" },
  primary: { background: "#f3dfd4", border: "#ddb9a2", text: "#b0522f" },
  success: { background: "#e5f1e7", border: "#bdd9c2", text: "#2e6b3b" },
  warning: { background: "#f7edda", border: "#e2cc97", text: "#8a6527" },
};

const metricThemes: Record<Tone, { background: string; border: string; label: string }> = {
  danger: { background: "#fff5f5", border: "#e9cccc", label: "#8c2f2f" },
  neutral: { background: "#fffdfb", border: "#ead8ca", label: "#7f4e33" },
  primary: { background: "#fff8f4", border: "#e8c6b3", label: "#b0522f" },
  success: { background: "#f6fbf7", border: "#cfe4d4", label: "#2e6b3b" },
  warning: { background: "#fffaf0", border: "#ead9aa", label: "#8a6527" },
};

const progressThemes: Record<Tone, { fill: string }> = {
  danger: { fill: "#b14646" },
  neutral: { fill: "#9b7a60" },
  primary: { fill: "#b0522f" },
  success: { fill: "#2e6b3b" },
  warning: { fill: "#a97a1c" },
};
