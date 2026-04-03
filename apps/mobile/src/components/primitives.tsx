import React, { type ComponentProps, type PropsWithChildren, type ReactNode, useEffect, useMemo, useRef } from "react";
import { Feather } from "@expo/vector-icons";
import {
  type DimensionValue,
  Animated,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  LayoutAnimation,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useShallow } from "zustand/react/shallow";
import { type ThemeMode, type ThemeTokens, useThemeStore } from "../theme/store";

type CardVariant = "default" | "muted" | "raised" | "subtle";
type Tone = "danger" | "neutral" | "primary" | "success" | "warning";

const FLOATING_TAB_BAR_BOTTOM = 32;
const FLOATING_TAB_BAR_HEIGHT = 62;
const FLOATING_TAB_BAR_CLEARANCE = FLOATING_TAB_BAR_BOTTOM + FLOATING_TAB_BAR_HEIGHT + 4;
const tabBarClearance = FLOATING_TAB_BAR_CLEARANCE;
const bottomDockPadding = FLOATING_TAB_BAR_CLEARANCE;

type ThemeBundle = ReturnType<typeof createThemeBundle>;

const themeBundleCache: Partial<Record<ThemeMode, ThemeBundle>> = {};

function createThemeBundle(tokens: ThemeTokens) {
  const mode = tokens.mode;

  const textStyles = StyleSheet.create({
    body: { color: tokens.textMuted, fontFamily: tokens.fontMono, fontWeight: "400", fontSize: 13, lineHeight: 19 },
    bodyStrong: { color: tokens.text, fontFamily: tokens.fontMonoStrong, fontWeight: "600", fontSize: 13, lineHeight: 19 },
    headingLg: { color: tokens.text, fontFamily: tokens.fontMonoStrong, fontWeight: "700", fontSize: 22, lineHeight: 28 },
    headingMd: { color: tokens.text, fontFamily: tokens.fontMonoStrong, fontWeight: "700", fontSize: 17, lineHeight: 23 },
    headingSm: { color: tokens.text, fontFamily: tokens.fontMonoStrong, fontWeight: "600", fontSize: 14, lineHeight: 19 },
    headingSmMuted: { color: tokens.textMuted, fontFamily: tokens.fontMonoStrong, fontWeight: "600", fontSize: 14, lineHeight: 19 },
    link: { color: tokens.primaryButton, fontFamily: tokens.fontMonoStrong, fontWeight: "600", fontSize: 13, lineHeight: 19 },
    mono: { color: tokens.textMuted, fontFamily: tokens.fontMono, fontSize: 12, lineHeight: 17 },
    monoStrong: { color: tokens.text, fontFamily: tokens.fontMonoStrong, fontSize: 12, lineHeight: 17 },
  });

  const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: tokens.background },
    scroll: { gap: 10, paddingHorizontal: 18, paddingTop: 14 },
    sheetScaffold: { flex: 1, gap: 10, paddingHorizontal: 18, paddingTop: 14 },
    sheetHero: { gap: 10 },
    sheetPanel: {
      backgroundColor: mode === "light" ? "rgba(255,255,255,0.85)" : mode === "reader" ? "rgba(245,240,232,0.90)" : "rgba(18,18,26,0.82)",
      borderColor: mode === "reader" ? "rgba(180,155,120,0.30)" : mode === "light" ? "rgba(0,0,0,0.07)" : "rgba(255,255,255,0.09)",
      borderRadius: 28,
      borderWidth: 1,
      gap: 12,
      marginTop: "auto",
      overflow: "hidden",
      shadowColor: "#000000",
      shadowOffset: { width: 0, height: -10 },
      shadowOpacity: mode === "light" ? 0.06 : 0.4,
      shadowRadius: 32,
      elevation: 10,
    },
    sheetHandle: {
      alignSelf: "center",
      backgroundColor: tokens.border,
      borderRadius: 999,
      height: 4,
      marginTop: 10,
      width: 36,
    },
    sheetContent: { gap: 12, paddingHorizontal: 16, paddingTop: 4 },
    modalBackdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: mode === "reader" ? "rgba(30,15,5,0.28)" : mode === "light" ? "rgba(10,10,20,0.22)" : "rgba(0,0,0,0.68)",
    },
    modalScaffold: {
      flex: 1,
      justifyContent: "flex-end",
    },
    modalCard: {
      backgroundColor: mode === "light" ? "rgba(255,255,255,0.90)" : mode === "reader" ? "rgba(245,240,232,0.93)" : "rgba(16,16,22,0.88)",
      borderColor: mode === "reader" ? "rgba(180,155,120,0.30)" : mode === "light" ? "rgba(0,0,0,0.07)" : "rgba(255,255,255,0.09)",
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      borderLeftWidth: 1,
      borderRightWidth: 1,
      borderTopWidth: 1,
      borderBottomWidth: 0,
      gap: 0,
      maxHeight: "90%",
      overflow: "hidden",
      shadowColor: "#000000",
      shadowOffset: { width: 0, height: -14 },
      shadowOpacity: mode === "light" ? 0.08 : 0.55,
      shadowRadius: 40,
      elevation: 24,
    },
    modalHeader: { gap: 6, paddingHorizontal: 16 },
    modalActions: {
      borderTopColor: mode === "light" ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.07)",
      borderTopWidth: StyleSheet.hairlineWidth,
      gap: 10,
      paddingHorizontal: 16,
      paddingTop: 12,
    },
    sideBarCard: {
      backgroundColor: mode === "light" ? "rgba(252,252,255,0.92)" : mode === "reader" ? "rgba(240,232,218,0.94)" : "rgba(14,14,20,0.88)",
      borderColor: mode === "reader" ? "rgba(180,155,120,0.35)" : mode === "light" ? "rgba(0,0,0,0.07)" : "rgba(255,255,255,0.09)",
      borderRightWidth: 1,
      height: "100%",
      maxWidth: "85%",
      overflow: "hidden",
      shadowColor: "#000000",
      shadowOffset: { width: 16, height: 0 },
      shadowOpacity: mode === "light" ? 0.10 : 0.55,
      shadowRadius: 48,
      elevation: 24,
      width: 320,
    },
    card: {
      backgroundColor: mode === "light" ? "rgba(255,255,255,0.75)" : mode === "reader" ? "rgba(250,245,235,0.80)" : "rgba(255,255,255,0.05)",
      borderColor: mode === "reader" ? "rgba(180,155,120,0.28)" : mode === "light" ? "rgba(0,0,0,0.07)" : "rgba(255,255,255,0.09)",
      borderWidth: 1,
      borderRadius: 14,
      gap: 10,
      padding: 14,
    },
    cardCompact: { gap: 6, padding: 10 },
    cardSubtle: {
      backgroundColor: mode === "reader" ? "rgba(220,208,190,0.40)" : mode === "light" ? "rgba(0,0,0,0.025)" : "rgba(255,255,255,0.035)",
    },
    cardRaised: {
      backgroundColor: mode === "light" ? "rgba(255,255,255,0.90)" : mode === "reader" ? "rgba(250,245,235,0.92)" : "rgba(255,255,255,0.07)",
      shadowColor: "#000000",
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: mode === "light" ? 0.06 : 0.30,
      shadowRadius: 20,
      elevation: 6,
    },
    section: { gap: 6 },
    eyebrow: { color: tokens.textMuted, fontFamily: tokens.fontMonoStrong, fontWeight: "600", fontSize: 10, letterSpacing: 1.0, textTransform: "uppercase" },
    title: { color: tokens.text, fontFamily: tokens.fontMonoStrong, fontWeight: "700", fontSize: 19, lineHeight: 24 },
    detail: { color: tokens.textMuted, fontFamily: tokens.fontMono, fontWeight: "400", fontSize: 13, lineHeight: 19 },
    label: { color: tokens.text, fontFamily: tokens.fontMonoStrong, fontWeight: "600", fontSize: 12, lineHeight: 16 },
    input: { backgroundColor: "transparent", color: tokens.text, fontFamily: tokens.fontMono, fontWeight: "400", fontSize: 14, minHeight: 42, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 14, borderWidth: 1 },
    button: { alignItems: "center", backgroundColor: tokens.primaryButton, borderColor: tokens.border, borderWidth: 1, borderRadius: 12, minHeight: 44, paddingHorizontal: 16, paddingVertical: 12 },
    buttonSecondary: { backgroundColor: tokens.secondaryButton },
    buttonDanger: { backgroundColor: tokens.dangerButton, borderColor: tokens.dangerButton },
    buttonCompact: { minHeight: 34, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 9 },
    buttonPressed: { opacity: 0.75 },
    buttonText: { color: tokens.primaryButtonText, fontFamily: tokens.fontMonoStrong, fontWeight: "700", fontSize: 13, lineHeight: 18 },
    buttonTextSecondary: { color: tokens.secondaryButtonText },
    buttonDisabled: { opacity: 0.35 },
    pill: {
      alignSelf: "flex-start",
      borderColor: tokens.border,
      borderWidth: 1,
      borderRadius: 999,
      maxWidth: "100%",
      overflow: "hidden",
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    pillText: { fontFamily: tokens.fontMonoStrong, fontWeight: "600", fontSize: 11, lineHeight: 14 },
    metricGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    metricCard: { borderRadius: 12, borderWidth: 1, flexBasis: 88, flexGrow: 1, gap: 5, minWidth: 88, padding: 10 },
    metricLabel: { fontFamily: tokens.fontStrong, fontWeight: "600", fontSize: 10, letterSpacing: 0.5, textTransform: "uppercase" },
    metricValue: { color: tokens.text, fontFamily: tokens.fontStrong, fontWeight: "700", fontSize: 17, lineHeight: 21 },
    metricDetail: { color: tokens.textMuted, fontFamily: tokens.fontProse, fontWeight: "400", fontSize: 11, lineHeight: 15 },
    progressBlock: { gap: 6 },
    progressHeader: { alignItems: "flex-start", flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "space-between" },
    progressLabel: { color: tokens.text, fontFamily: tokens.fontStrong, fontWeight: "600", fontSize: 13, lineHeight: 16 },
    progressDetail: { color: tokens.textMuted, fontFamily: tokens.fontProse, fontWeight: "400", fontSize: 12, lineHeight: 15 },
    progressTrack: { backgroundColor: tokens.cardSubtle, borderRadius: 999, height: 10, overflow: "hidden" },
    progressFill: { borderRadius: 999, height: "100%" },
    divider: { backgroundColor: tokens.border, height: 1, width: "100%" },
    inlineRow: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: 6 },
    listRow: {
      alignItems: "center",
      backgroundColor: mode === "light" ? "rgba(255,255,255,0.75)" : mode === "reader" ? "rgba(250,245,235,0.75)" : "rgba(255,255,255,0.05)",
      borderColor: mode === "reader" ? "rgba(180,155,120,0.28)" : mode === "light" ? "rgba(0,0,0,0.07)" : "rgba(255,255,255,0.09)",
      borderWidth: 1,
      borderRadius: 14,
      flexDirection: "row",
      gap: 8,
      justifyContent: "space-between",
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    listRowAccessory: { alignItems: "flex-end", flexShrink: 0, gap: 4, marginLeft: 8 },
    listRowCopy: { flex: 1, gap: 2 },
    listRowLeading: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 2 },
    listRowPressable: { width: "100%" },
    listRowPressed: { opacity: 0.84 },
    bottomDock: {
      backgroundColor: "transparent",
      gap: 8,
      paddingHorizontal: 14,
      paddingTop: 4,
    },
    terminalPanel: {
      backgroundColor: tokens.terminalBackground,
      borderColor: tokens.terminalBorder,
      borderRadius: 12,
      borderWidth: 1,
      gap: 3,
      minHeight: 100,
      padding: 10,
    },
    terminalLine: {
      color: tokens.terminalText,
      fontFamily: tokens.fontMono,
      fontSize: 12,
      lineHeight: 17,
    },
    terminalMeta: {
      color: tokens.terminalMuted,
      fontFamily: tokens.fontMono,
      fontSize: 11,
      lineHeight: 15,
    },
  });

  const pillThemes: Record<Tone, { background: string; border: string; text: string }> = {
    danger: { background: tokens.pillDangerBg, border: tokens.pillDangerBorder, text: tokens.pillDangerText },
    neutral: { background: tokens.pillNeutralBg, border: tokens.pillNeutralBorder, text: tokens.pillNeutralText },
    primary: { background: tokens.pillPrimaryBg, border: tokens.pillPrimaryBorder, text: tokens.pillPrimaryText },
    success: { background: tokens.pillSuccessBg, border: tokens.pillSuccessBorder, text: tokens.pillSuccessText },
    warning: { background: tokens.pillWarningBg, border: tokens.pillWarningBorder, text: tokens.pillWarningText },
  };

  const metricThemes: Record<Tone, { background: string; border: string; label: string }> = {
    danger: { background: tokens.pillDangerBg, border: tokens.pillDangerBorder, label: tokens.pillDangerText },
    neutral: { background: tokens.card, border: tokens.border, label: tokens.textMuted },
    primary: { background: tokens.pillPrimaryBg, border: tokens.pillPrimaryBorder, label: tokens.pillPrimaryText },
    success: { background: tokens.pillSuccessBg, border: tokens.pillSuccessBorder, label: tokens.pillSuccessText },
    warning: { background: tokens.pillWarningBg, border: tokens.pillWarningBorder, label: tokens.pillWarningText },
  };

  const progressThemes: Record<Tone, { fill: string }> = {
    danger: { fill: tokens.pillDangerBorder },
    neutral: { fill: tokens.textMuted },
    primary: { fill: tokens.pillPrimaryBorder },
    success: { fill: tokens.pillSuccessBorder },
    warning: { fill: tokens.pillWarningBorder },
  };

  return { styles, textStyles, tokens, pillThemes, metricThemes, progressThemes, mode };
}

export function useThemeStyles() {
  const { mode, tokens } = useThemeStore(
    useShallow((state) => ({
      mode: state.mode,
      tokens: state.tokens,
    })),
  );

  return useMemo(() => {
    const cached = themeBundleCache[mode];
    if (cached) {
      return cached;
    }

    const bundle = createThemeBundle(tokens);
    themeBundleCache[mode] = bundle;
    return bundle;
  }, [mode, tokens]);
}

export function Screen({ children }: PropsWithChildren) {
  const { styles } = useThemeStyles();
  const insets = useSafeAreaInsets();
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(insets.bottom + tabBarClearance, 128) },
        ]}
        keyboardShouldPersistTaps="handled"
        onScrollBeginDrag={Keyboard.dismiss}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function RefreshableScreen({
  children,
  onRefresh,
  refreshing = false,
}: PropsWithChildren<{ onRefresh?: () => void; refreshing?: boolean }>) {
  const { styles, tokens } = useThemeStyles();
  const insets = useSafeAreaInsets();
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(insets.bottom + tabBarClearance, 128) },
        ]}
        keyboardShouldPersistTaps="handled"
        onScrollBeginDrag={Keyboard.dismiss}
        refreshControl={
          onRefresh ? <RefreshControl onRefresh={onRefresh} refreshing={refreshing} tintColor={tokens.primaryButton} /> : undefined
        }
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
  onRefresh,
  renderItem,
  refreshing = false,
}: {
  data: readonly ItemT[];
  keyExtractor: (item: ItemT, index: number) => string;
  ListEmptyComponent?: ReactNode;
  ListHeaderComponent?: ReactNode;
  onRefresh?: () => void;
  renderItem: ({ item, index }: { index: number; item: ItemT }) => ReactNode;
  refreshing?: boolean;
}) {
  const { styles } = useThemeStyles();
  const insets = useSafeAreaInsets();
  return (
    <SafeAreaView style={styles.safeArea}>
      <FlatList
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(insets.bottom + tabBarClearance, 128) },
        ]}
        data={data as ItemT[]}
        keyExtractor={keyExtractor}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          ListEmptyComponent
            ? () => <View>{ListEmptyComponent}</View>
            : undefined
        }
        ListHeaderComponent={
          ListHeaderComponent
            ? () => <View>{ListHeaderComponent}</View>
            : undefined
        }
        onRefresh={onRefresh}
        renderItem={({ index, item }) => <>{renderItem({ index, item })}</>}
        refreshing={refreshing}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

export function SheetScaffold({
  children,
  hero,
}: PropsWithChildren<{ hero: ReactNode }>) {
  const { styles } = useThemeStyles();
  const insets = useSafeAreaInsets();

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.sheetScaffold}>
        <View style={styles.sheetHero}>{hero}</View>
        <View style={styles.sheetPanel}>
          <View style={styles.sheetHandle} />
          <ScrollView
            contentContainerStyle={[
              styles.sheetContent,
              { paddingBottom: Math.max(insets.bottom + tabBarClearance, 120) },
            ]}
            keyboardShouldPersistTaps="handled"
            onScrollBeginDrag={Keyboard.dismiss}
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </SafeAreaView>
  );
}

export function BottomCardModal({
  actions,
  children,
  detail,
  onClose,
  title,
  visible,
}: PropsWithChildren<{
  actions?: ReactNode;
  detail?: ReactNode;
  onClose: () => void;
  title: ReactNode;
  visible: boolean;
}>) {
  const { styles } = useThemeStyles();
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      translateY.setValue(0);
    }
  }, [translateY, visible]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gestureState) =>
          Math.abs(gestureState.dy) > Math.abs(gestureState.dx) && gestureState.dy > 4,
        onPanResponderMove: (_event, gestureState) => {
          translateY.setValue(Math.max(0, gestureState.dy));
        },
        onPanResponderRelease: (_event, gestureState) => {
          if (gestureState.dy > 90 || gestureState.vy > 0.9) {
            Animated.timing(translateY, {
              duration: 180,
              toValue: 420,
              useNativeDriver: true,
            }).start(({ finished }) => {
              if (finished) {
                translateY.setValue(0);
                onClose();
              }
            });
            return;
          }

          Animated.spring(translateY, {
            bounciness: 0,
            speed: 18,
            toValue: 0,
            useNativeDriver: true,
          }).start();
        },
      }),
    [onClose, translateY],
  );

  return (
    <Modal animationType="slide" onRequestClose={onClose} transparent visible={visible}>
      <View style={styles.modalScaffold}>
        <Pressable onPress={onClose} style={styles.modalBackdrop} />
        <Animated.View style={[styles.modalCard, { paddingTop: 10, transform: [{ translateY }] }]}>
          <View {...panResponder.panHandlers} style={{ alignItems: "center", paddingBottom: 2 }}>
            <View style={styles.sheetHandle} />
          </View>
          <View style={[styles.modalHeader, { paddingTop: 6 }]}>
            <Heading level={2}>{title}</Heading>
            {detail ? <Muted>{detail}</Muted> : null}
          </View>
          <ScrollView
            contentContainerStyle={[
              styles.sheetContent,
              { paddingBottom: Math.max(insets.bottom + 16, 28) },
            ]}
            keyboardShouldPersistTaps="handled"
            onScrollBeginDrag={Keyboard.dismiss}
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
          {actions ? (
            <View
              style={[
                styles.modalActions,
                { paddingBottom: Math.max(insets.bottom + 20, 24) },
              ]}
            >
              {actions}
            </View>
          ) : null}
        </Animated.View>
      </View>
    </Modal>
  );
}

export function SideBarModal({
  children,
  onClose,
  visible,
}: PropsWithChildren<{
  onClose: () => void;
  visible: boolean;
}>) {
  const { styles, tokens, mode } = useThemeStyles();
  const insets = useSafeAreaInsets();
  const slideAnim = React.useRef(new Animated.Value(-320)).current;

  React.useEffect(() => {
    if (visible) {
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(slideAnim, {
        toValue: -320,
        duration: 250,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, slideAnim]);

  return (
    <Modal animationType="none" onRequestClose={onClose} transparent visible={visible}>
      <View style={[styles.modalScaffold, { flexDirection: "row", justifyContent: "flex-start" }]}>
        <Pressable onPress={onClose} style={[styles.modalBackdrop, { zIndex: 0 }]} />
        <Animated.View style={[
          styles.sideBarCard,
          {
            zIndex: 1,
            transform: [{ translateX: slideAnim }],
            maxWidth: "82%",
            shadowColor: "#000",
            shadowOffset: { width: 20, height: 0 },
            shadowOpacity: mode === "light" ? 0.10 : 0.60,
            shadowRadius: 48,
            elevation: 24,
          }
        ]}>
          <SafeAreaView style={{ flex: 1 }}>
            <View style={{ flex: 1, paddingTop: 16, paddingBottom: Math.max(insets.bottom + 16, 24) }}>
              {children}
            </View>
          </SafeAreaView>
        </Animated.View>
      </View>
    </Modal>
  );
}

export function GlassCard({ children, style, compact }: PropsWithChildren<{ style?: any, compact?: boolean }>) {
  const { tokens, mode } = useThemeStyles();
  return (
    <View style={[{
      backgroundColor: mode === 'light' ? 'rgba(255, 255, 255, 0.80)' : 'rgba(255, 255, 255, 0.06)',
      borderColor: mode === 'light' ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.09)',
      borderWidth: 1,
      borderRadius: 24,
      padding: compact ? 16 : 24,
      overflow: 'hidden',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: mode === 'light' ? 0.06 : 0.35,
      shadowRadius: 24,
      elevation: 8,
    }, style]}>
      {children}
    </View>
  );
}

export function StackableCard({
  count,
  detail,
  icon,
  onToggle,
  onLongPress,
  title,
  children,
  collapsed
}: PropsWithChildren<{
  count?: string;
  detail: string;
  icon?: ComponentProps<typeof Feather>["name"];
  onToggle: () => void;
  onLongPress?: () => void;
  title: string;
  collapsed: boolean;
}>) {
  const { styles, tokens, mode } = useThemeStyles();

  const handleToggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    onToggle();
  };

  return (
    <Pressable onPress={handleToggle}>
      <View style={{
        backgroundColor: mode === 'light' ? 'rgba(255,255,255,0.82)' : mode === 'reader' ? 'rgba(250,245,235,0.85)' : 'rgba(255,255,255,0.06)',
        borderColor: mode === 'reader' ? 'rgba(180,155,120,0.28)' : mode === 'light' ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.09)',
        borderWidth: 1,
        borderRadius: 16,
        paddingHorizontal: 14,
        paddingVertical: 12,
        overflow: 'hidden',
      }}>
        {/* Header row */}
        <View style={{ flexDirection: 'row', alignItems: 'center', minWidth: 0 }}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 }}>
            {icon ? <Feather name={icon} size={13} color={tokens.textMuted} /> : null}
            <Text numberOfLines={1} style={{ fontFamily: tokens.fontMonoStrong, fontSize: 13, color: tokens.text, fontWeight: "600", flexShrink: 1 }}>{title}</Text>
            {count && count !== "0" ? (
              <View style={{ backgroundColor: mode === 'light' ? "rgba(0,0,0,0.07)" : "rgba(255,255,255,0.10)", borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1, flexShrink: 0 }}>
                <Text numberOfLines={1} style={{ fontSize: 11, color: tokens.text, fontFamily: tokens.fontMonoStrong }}>{count}</Text>
              </View>
            ) : null}
          </View>
          <Feather name={collapsed ? "chevron-down" : "chevron-up"} size={14} color={tokens.textMuted} style={{ marginLeft: 8, flexShrink: 0 }} />
        </View>

        {/* Subtitle when collapsed */}
        {collapsed && detail ? (
          <Text style={{ color: tokens.textMuted, fontFamily: tokens.fontMono, fontSize: 12, lineHeight: 16, marginTop: 2 }}>{detail}</Text>
        ) : null}

        {/* Expanded content */}
        {!collapsed ? (
          <View style={{ marginTop: 12, gap: 8, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: mode === 'reader' ? 'rgba(180,155,120,0.25)' : mode === 'light' ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.07)' }}>
            {children}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

export function FlaudeLogo() {
  const { tokens } = useThemeStyles();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12, opacity: 0.3 }}>
      <Text style={{ fontFamily: tokens.fontMonoStrong, fontSize: 32, fontWeight: "700", color: tokens.text, letterSpacing: 4 }}>FLAUDE</Text>
    </View>
  );
}

export function Card({
  children,
  compact = false,
  dense = false,
  variant = "default",
}: PropsWithChildren<{ compact?: boolean; dense?: boolean; variant?: CardVariant }>) {
  const { styles } = useThemeStyles();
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

export function NoticeCard({
  action,
  children,
  tone = "neutral",
  title,
}: PropsWithChildren<{
  action?: ReactNode;
  tone?: Tone;
  title: string;
}>) {
  const variant: CardVariant = tone === "neutral" ? "subtle" : "muted";

  return (
    <Card compact variant={variant}>
      <InlineRow>
        <Pill tone={tone}>{title}</Pill>
      </InlineRow>
      {children ? <Muted>{children}</Muted> : null}
      {action ? action : null}
    </Card>
  );
}

export function SectionTitle({
  eyebrow,
  title,
  detail,
}: { detail?: string; eyebrow?: string; title: string }) {
  const { styles } = useThemeStyles();
  return (
    <View style={styles.section}>
      {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
      <Text numberOfLines={1} style={styles.title}>
        {title}
      </Text>
      {detail ? (
        <Text numberOfLines={2} style={styles.detail}>
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

export function Heading({ children, level = 2 }: PropsWithChildren<{ level?: 1 | 2 | 3 }>) {
  const { textStyles } = useThemeStyles();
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
  const { textStyles } = useThemeStyles();
  return <Text style={muted ? textStyles.headingSmMuted : textStyles.headingMd}>{children}</Text>;
}

export function Label({ children }: PropsWithChildren) {
  const { styles } = useThemeStyles();
  return <Text style={styles.label}>{children}</Text>;
}

export function Field(props: React.ComponentProps<typeof TextInput>) {
  const { styles, tokens } = useThemeStyles();
  const { style, ...rest } = props;
  return <TextInput placeholderTextColor={tokens.textMuted} style={[styles.input, style]} {...rest} />;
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
  tone?: "primary" | "secondary" | "danger" | "ghost";
}>) {
  const { styles } = useThemeStyles();
  return (
    <Pressable
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        tone === "ghost" ? { backgroundColor: "transparent", borderWidth: 0 } : null,
        size === "compact" ? styles.buttonCompact : null,
        tone === "secondary" ? styles.buttonSecondary : null,
        tone === "danger" ? styles.buttonDanger : null,
        pressed && !disabled ? styles.buttonPressed : null,
        disabled ? styles.buttonDisabled : null,
      ]}
    >
      <Text
        numberOfLines={1}
        style={[
          styles.buttonText,
          tone === "secondary" || tone === "ghost" ? styles.buttonTextSecondary : null,
          { flexShrink: 1 },
        ]}
      >
        {children}
      </Text>
    </Pressable>
  );
}

export function Pill({ children, tone = "neutral" }: PropsWithChildren<{ tone?: Tone }>) {
  const { styles, pillThemes, tokens } = useThemeStyles();
  const theme = pillThemes[tone];
  return (
    <View style={[styles.pill, { backgroundColor: theme.background, borderColor: theme.border }]}>
      <Text
        numberOfLines={1}
        style={[styles.pillText, { color: theme.text, flexShrink: 1, fontFamily: tokens.fontStrong }]}
      >
        {children}
      </Text>
    </View>
  );
}

export function MetricGrid({ children }: PropsWithChildren) {
  const { styles } = useThemeStyles();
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
  const { styles, metricThemes } = useThemeStyles();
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
  const { styles, progressThemes } = useThemeStyles();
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
  const { styles } = useThemeStyles();
  return <View style={styles.divider} />;
}

export function InlineRow({ children }: PropsWithChildren) {
  const { styles } = useThemeStyles();
  return <View style={styles.inlineRow}>{children}</View>;
}

export function BottomDock({ children }: PropsWithChildren) {
  const { styles } = useThemeStyles();
  return (
    <View
      style={[
        styles.bottomDock,
        { paddingBottom: bottomDockPadding },
      ]}
    >
      {children}
    </View>
  );
}

export function Muted({ children, mono = false }: PropsWithChildren<{ mono?: boolean }>) {
  const { styles, textStyles } = useThemeStyles();
  return <Text style={[styles.detail, mono ? textStyles.mono : null]}>{children}</Text>;
}

export function StateNotice({
  action,
  detail,
  tone = "neutral",
  title,
}: {
  action?: ReactNode;
  detail: ReactNode;
  title: ReactNode;
  tone?: Tone;
}) {
  return (
    <Card compact variant="subtle">
      <InlineRow>
        <Pill tone={tone}>{title}</Pill>
      </InlineRow>
      <Muted>{detail}</Muted>
      {action}
    </Card>
  );
}

export function MonoText({ children }: PropsWithChildren) {
  const { textStyles } = useThemeStyles();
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
  const { styles, textStyles } = useThemeStyles();
  const endSlot = trailing ?? accessory;
  const resolvedEndSlot =
    typeof endSlot === "string" || typeof endSlot === "number"
      ? <Text style={textStyles.bodyStrong}>{endSlot}</Text>
      : endSlot;
  const content = (
    <>
      <View style={styles.listRowCopy}>
        {leading ? <View style={styles.listRowLeading}>{leading}</View> : null}
        <Text numberOfLines={2} style={[textStyles.headingSm, titleMono ? textStyles.monoStrong : null]}>
          {title}
        </Text>
        {detail ? (
          <Text numberOfLines={2} style={textStyles.body}>
            {detail}
          </Text>
        ) : null}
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

export function TerminalPanel({ children }: PropsWithChildren) {
  const { styles } = useThemeStyles();
  return <View style={[styles.terminalPanel, { flexGrow: 1 }]}>{children}</View>;
}

export function TerminalLine({
  children,
  muted = false,
}: PropsWithChildren<{ muted?: boolean }>) {
  const { styles } = useThemeStyles();
  return (
    <Text
      style={[muted ? styles.terminalMeta : styles.terminalLine, { flex: 1, flexShrink: 1 }]}
      numberOfLines={2}
    >
      {children}
    </Text>
  );
}
