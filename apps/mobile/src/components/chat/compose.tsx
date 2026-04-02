import { type ComponentProps } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import {
  ActionButton,
  BottomDock,
  Card,
  Field,
  InlineRow,
  Muted,
  Pill,
  useThemeStyles,
} from "../primitives";
import { getComposeActionLabel, getComposeContextLine, getComposeDraftSummary } from "../../lib/chat-compose";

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
      
      <View style={{
        backgroundColor: tokens.mode === "light" ? "rgba(255,255,255,0.9)" : "rgba(30,41,59,0.9)",
        borderColor: tokens.border,
        borderWidth: 1,
        borderRadius: 24,
        paddingHorizontal: 12,
        paddingVertical: 12,
        gap: 8,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: tokens.mode === "light" ? 0.05 : 0.2,
        shadowRadius: 12,
        elevation: 4,
      }}>
        <Field
          multiline
          numberOfLines={3}
          onChangeText={props.onChangeDraft}
          placeholder="Ask anything... @files, $skills, /commands"
          style={{
            flex: 1,
            maxHeight: 136,
            minHeight: 40,
            borderWidth: 0,
            paddingHorizontal: 4,
            paddingVertical: 0,
            textAlignVertical: "top",
            backgroundColor: "transparent",
            fontFamily: tokens.fontMono,
            fontSize: 13,
          }}
          value={props.draft}
        />

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Pressable onPress={props.onOpenAddContext} style={{ padding: 4 }}>
              <Feather name="plus" size={18} color={tokens.textMuted} />
            </Pressable>
            <ComposerControlChip icon="cpu" onPress={props.onOpenModel} text={props.modelLabel.split(" ")[0] || props.modelLabel} />
            <ComposerControlChip icon="sliders" onPress={props.onOpenConversationMode} text={props.modeLabel} />
          </View>
          
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Pressable style={{ padding: 4 }}>
              <Feather name="mic" size={18} color={tokens.textMuted} />
            </Pressable>
            <Pressable 
              disabled={!props.canSubmit} 
              onPress={props.onSubmit} 
              style={{
                width: 32,
                height: 32,
                borderRadius: 16,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: props.canSubmit ? tokens.text : "transparent",
                borderWidth: props.canSubmit ? 0 : 1,
                borderColor: tokens.border,
              }}
            >
              <Feather name="arrow-up" size={16} color={props.canSubmit ? tokens.background : tokens.textMuted} />
            </Pressable>
          </View>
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
}) {
  const { tokens } = useThemeStyles();
  const draftSummary = getComposeDraftSummary(props.draft);
  const focusStateLabel = !props.draftRestored
    ? "Restoring draft"
    : props.updatingThreadPreferences
      ? "Saving thread controls"
      : "Draft stays with this thread";

  return (
    <Modal animationType="slide" onRequestClose={props.onClose} visible={props.visible}>
      <SafeAreaView style={{ backgroundColor: tokens.background, flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
          <View style={{ flex: 1, gap: 14, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
            <InlineRow>
              <ActionButton onPress={props.onClose} size="compact" tone="secondary">
                Collapse
              </ActionButton>
              <View style={{ flex: 1 }}>
                <Text
                  numberOfLines={1}
                  style={{ color: tokens.text, fontFamily: tokens.fontStrong, fontSize: 17, fontWeight: "700" }}
                >
                  Focused compose
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    color: tokens.textMuted,
                    fontFamily: tokens.fontProse,
                    fontSize: 12,
                    lineHeight: 16,
                  }}
                >
                  {getComposeContextLine({
                    projectName: props.projectName,
                    threadTitle: props.threadTitle,
                  })}
                </Text>
              </View>
              <ActionButton disabled={!props.canSubmit} onPress={props.onSubmit} size="compact">
                {props.sending ? "Sending..." : "Send"}
              </ActionButton>
            </InlineRow>

            <View style={{ gap: 8, paddingBottom: 10 }}>
              <InlineRow>
                <ComposerControlChip
                  icon="sliders"
                  onPress={props.onOpenConversationMode}
                  text={props.modeLabel}
                />
                <ComposerControlChip icon="cpu" onPress={props.onOpenModel} text={props.modelLabel} />
                <ComposerControlChip icon="plus-circle" onPress={props.onOpenAddContext} text="Add context" />
              </InlineRow>
            </View>

            <View style={{ flex: 1, gap: 10 }}>
              <Field
                autoFocus={props.visible}
                multiline
                onChangeText={props.onChangeDraft}
                placeholder="Describe the code work you want Flaude to inspect, change, or verify..."
                style={{ flex: 1, minHeight: 320, paddingTop: 14, textAlignVertical: "top" }}
                value={props.draft}
              />
              <InlineRow>
                <Pill tone="neutral">{draftSummary.lineLabel}</Pill>
                <Pill tone="neutral">{draftSummary.characterCount} chars</Pill>
              </InlineRow>
              {props.controlMessage ? <Muted>{props.controlMessage}</Muted> : null}
              <Muted>{props.providerSummary}</Muted>
              <Muted>{props.runtimeTruth}</Muted>
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
