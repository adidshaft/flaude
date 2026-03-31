import type { PropsWithChildren, ReactNode } from "react";
import {
  type DimensionValue,
  FlatList,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { fontFamilies } from "../theme/typography";

type CardVariant = "default" | "muted" | "raised" | "subtle";
type Tone = "danger" | "neutral" | "primary" | "success" | "warning";

export function Screen({ children }: PropsWithChildren) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function ScreenList<ItemT>({
  data,
  keyExtractor,
  ListEmptyComponent,
  ListHeaderComponent,
  renderItem,
}: {
  data: readonly ItemT[];
  keyExtractor: (item: ItemT, index: number) => string;
  ListEmptyComponent?: ReactNode;
  ListHeaderComponent?: ReactNode;
  renderItem: ({ item, index }: { index: number; item: ItemT }) => ReactNode;
}) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <FlatList
        contentContainerStyle={styles.scroll}
        data={data as ItemT[]}
        keyExtractor={keyExtractor}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={ListEmptyComponent ? <>{ListEmptyComponent}</> : null}
        ListHeaderComponent={ListHeaderComponent ? <>{ListHeaderComponent}</> : null}
        renderItem={({ index, item }) => <>{renderItem({ index, item })}</>}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

export function Card({
  children,
  compact = false,
  dense = false,
  variant = "default",
}: PropsWithChildren<{ compact?: boolean; dense?: boolean; variant?: CardVariant }>) {
  return (
    <View
      style={[
        styles.card,
        variant === "subtle" || variant === "muted" ? styles.cardSubtle : null,
        variant === "raised" ? styles.cardRaised : null,
        compact || dense ? styles.cardCompact : null,
      ]}
    >
      {children}
    </View>
  );
}

export function SectionTitle({
  eyebrow,
  title,
  detail,
}: { detail?: string; eyebrow?: string; title: string }) {
  return (
    <View style={styles.section}>
      {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
      <Text style={styles.title}>{title}</Text>
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
    </View>
  );
}

export function Heading({ children, level = 2 }: PropsWithChildren<{ level?: 1 | 2 | 3 }>) {
  return (
    <Text
      style={
        level === 1
          ? textStyles.headingLg
          : level === 2
            ? textStyles.headingMd
            : textStyles.headingSm
      }
    >
      {children}
    </Text>
  );
}

export function HeadingText({ children, muted = false }: PropsWithChildren<{ muted?: boolean }>) {
  return <Text style={muted ? textStyles.headingSmMuted : textStyles.headingMd}>{children}</Text>;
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
  size = "default",
  tone = "primary",
}: PropsWithChildren<{
  disabled?: boolean;
  onPress?: () => void;
  size?: "compact" | "default";
  tone?: "primary" | "secondary" | "danger";
}>) {
  return (
    <Pressable
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        size === "compact" ? styles.buttonCompact : null,
        tone === "secondary" ? styles.buttonSecondary : null,
        tone === "danger" ? styles.buttonDanger : null,
        pressed && !disabled ? styles.buttonPressed : null,
        disabled ? styles.buttonDisabled : null,
      ]}
    >
      <Text style={[styles.buttonText, tone === "secondary" ? styles.buttonTextSecondary : null]}>
        {children}
      </Text>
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
    <View
      style={[styles.metricCard, { borderColor: theme.border, backgroundColor: theme.background }]}
    >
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

export function Muted({ children, mono = false }: PropsWithChildren<{ mono?: boolean }>) {
  return <Text style={[styles.detail, mono ? textStyles.mono : null]}>{children}</Text>;
}

export function MonoText({ children }: PropsWithChildren) {
  return <Text style={textStyles.mono}>{children}</Text>;
}

export function ListRow({
  accessory,
  detail,
  leading,
  onPress,
  trailing,
  title,
  titleMono = false,
}: {
  accessory?: ReactNode;
  detail?: ReactNode;
  leading?: ReactNode;
  onPress?: () => void;
  trailing?: ReactNode;
  title: ReactNode;
  titleMono?: boolean;
}) {
  const endSlot = trailing ?? accessory;
  const resolvedEndSlot =
    typeof endSlot === "string" || typeof endSlot === "number"
      ? <Text style={textStyles.bodyStrong}>{endSlot}</Text>
      : endSlot;
  const content = (
    <>
      <View style={styles.listRowCopy}>
        {leading ? <View style={styles.listRowLeading}>{leading}</View> : null}
        <Text style={[textStyles.headingSm, titleMono ? textStyles.monoStrong : null]}>
          {title}
        </Text>
        {detail ? <Text style={textStyles.body}>{detail}</Text> : null}
      </View>
      {resolvedEndSlot ? <View style={styles.listRowAccessory}>{resolvedEndSlot}</View> : null}
    </>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [
          styles.listRow,
          styles.listRowPressable,
          pressed ? styles.listRowPressed : null,
        ]}
      >
        {content}
      </Pressable>
    );
  }

  return <View style={styles.listRow}>{content}</View>;
}

export const textStyles = StyleSheet.create({
  body: {
    color: "#655b52",
    fontFamily: fontFamilies.body,
    fontSize: 15,
    lineHeight: 21,
  },
  bodyStrong: {
    color: "#2b241f",
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
    lineHeight: 20,
  },
  headingLg: {
    color: "#1e1915",
    fontFamily: fontFamilies.bold,
    fontSize: 22,
    lineHeight: 26,
  },
  headingMd: {
    color: "#1e1915",
    fontFamily: fontFamilies.bold,
    fontSize: 18,
    lineHeight: 22,
  },
  headingSm: {
    color: "#28211d",
    fontFamily: fontFamilies.semibold,
    fontSize: 16,
    lineHeight: 20,
  },
  headingSmMuted: {
    color: "#4c4038",
    fontFamily: fontFamilies.semibold,
    fontSize: 16,
    lineHeight: 20,
  },
  link: {
    color: "#a14a2b",
    fontFamily: fontFamilies.semibold,
    fontSize: 16,
    lineHeight: 20,
  },
  mono: {
    color: "#5a524b",
    fontFamily: fontFamilies.mono,
    fontSize: 13,
    lineHeight: 18,
  },
  monoStrong: {
    color: "#302924",
    fontFamily: fontFamilies.monoStrong,
    fontSize: 13,
    lineHeight: 18,
  },
});

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f7f3ee",
  },
  scroll: {
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 30,
  },
  card: {
    backgroundColor: "#fffefb",
    borderColor: "#eadfd4",
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 9,
    padding: 13,
  },
  cardCompact: {
    gap: 8,
    padding: 11,
  },
  cardSubtle: {
    backgroundColor: "#fbf7f2",
    borderColor: "#eee3d9",
  },
  cardRaised: {
    backgroundColor: "#fffaf4",
    borderColor: "#e8d5c6",
  },
  section: {
    gap: 4,
  },
  eyebrow: {
    color: "#8d5a41",
    fontFamily: fontFamilies.semibold,
    fontSize: 11,
    letterSpacing: 0.9,
    textTransform: "uppercase",
  },
  title: {
    color: "#1e1915",
    fontFamily: fontFamilies.bold,
    fontSize: 24,
    lineHeight: 28,
  },
  detail: {
    color: "#645a52",
    fontFamily: fontFamilies.body,
    fontSize: 15,
    lineHeight: 21,
  },
  label: {
    color: "#473b33",
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    lineHeight: 16,
  },
  input: {
    backgroundColor: "#fffefc",
    borderColor: "#dcc7b8",
    borderRadius: 14,
    borderWidth: 1,
    color: "#201714",
    fontFamily: fontFamilies.body,
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  button: {
    alignItems: "center",
    backgroundColor: "#a45535",
    borderColor: "#9b4d30",
    borderWidth: 1,
    borderRadius: 14,
    minHeight: 44,
    paddingHorizontal: 15,
    paddingVertical: 11,
  },
  buttonSecondary: {
    backgroundColor: "#f3ece5",
    borderColor: "#e2d5ca",
  },
  buttonDanger: {
    backgroundColor: "#8c2f2f",
  },
  buttonCompact: {
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  buttonPressed: {
    opacity: 0.84,
  },
  buttonText: {
    color: "#fff9f4",
    fontFamily: fontFamilies.bold,
    fontSize: 15,
    lineHeight: 18,
  },
  buttonTextSecondary: {
    color: "#4d4037",
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  pill: {
    alignSelf: "flex-start",
    borderColor: "#e1d1c5",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  pillText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    lineHeight: 15,
  },
  metricGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  metricCard: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    flexBasis: 120,
    flexGrow: 1,
    gap: 4,
    minWidth: 120,
    padding: 12,
  },
  metricLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11,
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  metricValue: {
    color: "#1f1a17",
    fontFamily: fontFamilies.bold,
    fontSize: 20,
    lineHeight: 24,
  },
  metricDetail: {
    color: "#655b52",
    fontFamily: fontFamilies.body,
    fontSize: 12,
    lineHeight: 16,
  },
  progressBlock: {
    gap: 6,
  },
  progressHeader: {
    alignItems: "flex-start",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    justifyContent: "space-between",
  },
  progressLabel: {
    color: "#473b33",
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    lineHeight: 16,
  },
  progressDetail: {
    color: "#655b52",
    fontFamily: fontFamilies.body,
    fontSize: 12,
    lineHeight: 15,
  },
  progressTrack: {
    backgroundColor: "#efe3d7",
    borderRadius: 999,
    height: 10,
    overflow: "hidden",
  },
  progressFill: {
    borderRadius: 999,
    height: "100%",
  },
  divider: {
    backgroundColor: "#ebddd1",
    height: StyleSheet.hairlineWidth,
    width: "100%",
  },
  inlineRow: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  listRow: {
    alignItems: "center",
    backgroundColor: "#fcf8f4",
    borderColor: "#eee2d8",
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    gap: 10,
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  listRowAccessory: {
    alignItems: "flex-end",
    flexShrink: 0,
    gap: 4,
    marginLeft: 10,
  },
  listRowCopy: {
    flex: 1,
    gap: 2,
  },
  listRowLeading: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 2,
  },
  listRowPressable: {
    width: "100%",
  },
  listRowPressed: {
    opacity: 0.84,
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
