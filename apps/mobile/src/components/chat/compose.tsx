import { type ComponentProps } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  Text,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import {
  BottomDock,
  Field,
  Muted,
  Pill,
  useThemeStyles,
} from "../primitives";
import { getComposeContextLine, getComposeDraftSummary } from "../../lib/chat-compose";

type Tone = "danger" | "neutral" | "primary" | "success" | "warning";

export function ComposerControlChip({
  icon,
  onPress,
  text,
}: {
  icon: ComponentProps<typeof Feather>["name"];
  onPress: () => void;
  text: string;
}) {
  const { tokens } = useThemeStyles();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        opacity: pressed ? 0.78 : 1,
      })}
    >
      <View
        style={{
          alignItems: "center",
          backgroundColor: tokens.mode === "light" ? "rgba(0,0,0,0.03)" : "rgba(255,255,255,0.05)",
          borderColor: tokens.border,
          borderRadius: 16,
          borderWidth: 1,
          flexDirection: "row",
          gap: 4,
          paddingHorizontal: 8,
          paddingVertical: 4,
        }}
      >
        <Text
          numberOfLines={1}
          style={{
            color: tokens.text,
            fontFamily: tokens.fontMonoStrong,
            fontSize: 11,
          }}
        >
          {text}
        </Text>
        <Feather color={tokens.textMuted} name="chevron-down" size={12} />
      </View>
    </Pressable>
  );
}

export function CompactChatComposer(props: {
  canSubmit: boolean;
  controlMessage?: string | null;
  draft: string;
  draftRestored: boolean;
  modeBiasLabel: string;
  modeLabel: string;
  modelAvailabilityLabel?: string | null;
  modelAvailabilityTone?: Tone;
  modelCostLabel?: string | null;
  modelLabel: string;
  modelMetadataLine?: string | null;
  onChangeDraft: (value: string) => void;
  onOpenAddContext: () => void;
  onOpenCompose: () => void;
  onOpenConversationMode: () => void;
  onOpenModel: () => void;
  onSubmit: () => void;
  projectName?: string | null;
  runtimeTruth: string;
  sending: boolean;
  threadStateLabel: string;
  updatingThreadPreferences: boolean;
}) {
  const { tokens } = useThemeStyles();
  const draftSummary = getComposeDraftSummary(props.draft);

  return (
    <BottomDock>
      {props.controlMessage ? <Muted>{props.controlMessage}</Muted> : null}

      {/* Top controls row: + | model | mode | ... | expand */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 2 }}>
        <Pressable onPress={props.onOpenAddContext} hitSlop={10} style={{ padding: 3 }}>
          <Feather name="plus" size={17} color={tokens.textMuted} />
        </Pressable>
        <ComposerControlChip icon="cpu" onPress={props.onOpenModel} text={props.modelLabel.split(" ")[0] || props.modelLabel} />
        <ComposerControlChip icon="sliders" onPress={props.onOpenConversationMode} text={props.modeLabel} />
        <View style={{ flex: 1 }} />
        <Pressable onPress={props.onOpenCompose} hitSlop={10} style={{ padding: 3 }}>
          <Feather name="maximize-2" size={14} color={tokens.textMuted} />
        </Pressable>
      </View>

      {/* Glassmorphic pill: text + mic + send */}
      <View style={{
        backgroundColor: tokens.mode === "light" ? "rgba(255,255,255,0.92)" : "rgba(255,255,255,0.07)",
        borderColor: tokens.mode === "light" ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.11)",
        borderWidth: 1,
        borderRadius: 22,
        paddingHorizontal: 14,
        paddingVertical: 10,
        flexDirection: "row",
        alignItems: "flex-end",
        gap: 10,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: tokens.mode === "light" ? 0.06 : 0.35,
        shadowRadius: 20,
        elevation: 8,
      }}>
        <Field
          multiline
          numberOfLines={3}
          onChangeText={props.onChangeDraft}
          placeholder="Ask anything... @files, $skills, /commands"
          style={{
            flex: 1,
            maxHeight: 72,  // ~3 lines at ~22px each
            minHeight: 22,
            borderWidth: 0,
            paddingHorizontal: 0,
            paddingVertical: 0,
            textAlignVertical: "top",
            backgroundColor: "transparent",
            fontFamily: tokens.fontMono,
            fontSize: 13,
            lineHeight: 20,
          }}
          value={props.draft}
        />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingBottom: 2 }}>
          <Pressable hitSlop={8} style={{ padding: 2 }}>
            <Feather name="mic" size={17} color={tokens.textMuted} />
          </Pressable>
          <Pressable
            disabled={!props.canSubmit}
            onPress={props.onSubmit}
            style={{
              width: 30,
              height: 30,
              borderRadius: 15,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: props.canSubmit ? tokens.text : "transparent",
              borderWidth: props.canSubmit ? 0 : 1,
              borderColor: tokens.border,
            }}
          >
            <Feather name="arrow-up" size={15} color={props.canSubmit ? tokens.background : tokens.textMuted} />
          </Pressable>
        </View>
      </View>

      {!props.draftRestored ? <Muted>Restoring draft...</Muted> : null}
      {props.updatingThreadPreferences ? <Muted>Updating controls...</Muted> : null}
    </BottomDock>
  );
}

export function FocusedComposeModal(props: {
  canSubmit: boolean;
  controlMessage?: string | null;
  draft: string;
  draftRestored: boolean;
  modeLabel: string;
  modelAvailabilityLabel?: string | null;
  modelAvailabilityTone?: Tone;
  modelLabel: string;
  onChangeDraft: (value: string) => void;
  onClose: () => void;
  onOpenAddContext: () => void;
  onOpenConversationMode: () => void;
  onOpenModel: () => void;
  onSubmit: () => void;
  projectName?: string | null;
  providerSummary: string;
  runtimeTruth: string;
  sending: boolean;
  threadTitle?: string | null;
  updatingThreadPreferences: boolean;
  visible: boolean;
  /** Render additional overlays (e.g. ContextSelectorModal) INSIDE this Modal so they appear on top. */
  overlays?: React.ReactNode;
}) {
  const { tokens } = useThemeStyles();
  const draftSummary = getComposeDraftSummary(props.draft);
  const contextLine = getComposeContextLine({
    projectName: props.projectName,
    threadTitle: props.threadTitle,
  });

  return (
    <Modal animationType="slide" onRequestClose={props.onClose} visible={props.visible}>
      <SafeAreaView style={{ backgroundColor: tokens.background, flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
          {/* ── Header ── */}
          <View style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingHorizontal: 14,
            paddingTop: 10,
            paddingBottom: 8,
            borderBottomWidth: 1,
            borderBottomColor: tokens.border,
          }}>
            <Pressable
              onPress={props.onClose}
              hitSlop={8}
              style={({ pressed }) => ({
                opacity: pressed ? 0.7 : 1,
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                backgroundColor: tokens.mode === "light" ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.08)",
                borderRadius: 12,
                paddingHorizontal: 10,
                paddingVertical: 6,
              })}
            >
              <Feather name="chevron-down" size={14} color={tokens.textMuted} />
              <Text style={{ fontFamily: tokens.fontMonoStrong, fontSize: 12, color: tokens.textMuted }}>Collapse</Text>
            </Pressable>

            <View style={{ flex: 1, alignItems: "center" }}>
              <Text
                numberOfLines={1}
                style={{ color: tokens.text, fontFamily: tokens.fontMonoStrong, fontSize: 14, fontWeight: "700" }}
              >
                Focused compose
              </Text>
              {contextLine ? (
                <Text
                  numberOfLines={1}
                  style={{ color: tokens.textMuted, fontFamily: tokens.fontMono, fontSize: 11, lineHeight: 15 }}
                >
                  {contextLine}
                </Text>
              ) : null}
            </View>

            <Pressable
              disabled={!props.canSubmit}
              onPress={props.onSubmit}
              style={({ pressed }) => ({
                opacity: pressed ? 0.8 : props.canSubmit ? 1 : 0.4,
                backgroundColor: props.canSubmit ? tokens.text : "transparent",
                borderWidth: props.canSubmit ? 0 : 1,
                borderColor: tokens.border,
                borderRadius: 12,
                paddingHorizontal: 14,
                paddingVertical: 7,
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
              })}
            >
              <Feather
                name={props.sending ? "loader" : "send"}
                size={13}
                color={props.canSubmit ? tokens.background : tokens.textMuted}
              />
              <Text
                style={{
                  fontFamily: tokens.fontMonoStrong,
                  fontSize: 12,
                  fontWeight: "700",
                  color: props.canSubmit ? tokens.background : tokens.textMuted,
                }}
              >
                {props.sending ? "Sending" : "Send"}
              </Text>
            </Pressable>
          </View>

          {/* ── Control chips row ── */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 8, flexWrap: "wrap" }}>
            <ComposerControlChip icon="sliders" onPress={props.onOpenConversationMode} text={props.modeLabel} />
            <ComposerControlChip icon="cpu" onPress={props.onOpenModel} text={props.modelLabel} />
            <ComposerControlChip icon="plus-circle" onPress={props.onOpenAddContext} text="Add context" />
          </View>

          {/* ── Text area ── */}
          <View style={{ flex: 1, paddingHorizontal: 14, paddingBottom: 8 }}>
            <Field
              autoFocus={props.visible}
              multiline
              onChangeText={props.onChangeDraft}
              placeholder="Describe the code change, inspection, or verification you want Flaude to work on..."
              style={{
                flex: 1,
                paddingTop: 12,
                paddingHorizontal: 14,
                paddingVertical: 12,
                textAlignVertical: "top",
                backgroundColor: tokens.mode === "light" ? "rgba(0,0,0,0.02)" : "rgba(255,255,255,0.03)",
                borderColor: tokens.border,
                borderRadius: 16,
                fontSize: 14,
                fontFamily: tokens.fontProse,
                lineHeight: 20,
              }}
              value={props.draft}
            />
          </View>

          {/* ── Footer meta row ── */}
          <View style={{
            flexDirection: "row",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 6,
            paddingHorizontal: 14,
            paddingBottom: 16,
          }}>
            <Pill tone="neutral">{draftSummary.lineLabel}</Pill>
            <Pill tone="neutral">{draftSummary.characterCount} chars</Pill>
            {props.controlMessage ? (
              <Pill tone="warning">{props.controlMessage}</Pill>
            ) : null}
            {props.updatingThreadPreferences ? (
              <Pill tone="neutral">Saving controls...</Pill>
            ) : null}
            {!props.draftRestored ? (
              <Pill tone="neutral">Restoring draft...</Pill>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
      {/* Overlays render inside this Modal so they sit on top of the compose card */}
      {props.overlays}
    </Modal>
  );
}
