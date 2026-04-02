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
          backgroundColor: tokens.cardSubtle,
          borderColor: tokens.border,
          borderRadius: 999,
          borderWidth: 1,
          flexDirection: "row",
          gap: 6,
          paddingHorizontal: 10,
          paddingVertical: 7,
        }}
      >
        <Feather color={tokens.textMuted} name={icon} size={13} />
        <Text
          numberOfLines={1}
          style={{
            color: tokens.text,
            fontFamily: tokens.fontStrong,
            fontSize: 12,
            fontWeight: "600",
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
      
      {/* Context Chips (Models, Modes) */}
      <View style={{ flexDirection: "row", paddingBottom: 12, gap: 12, alignItems: "center", justifyContent: "space-between" }}>
        <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <Pressable onPress={props.onOpenModel} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Text style={{ fontFamily: tokens.fontStrong, fontSize: 13, color: tokens.text, fontWeight: "600" }}>{props.modelLabel}</Text>
            <Feather name="chevron-down" size={14} color={tokens.textMuted} />
          </Pressable>
          <View style={{ width: 1, height: 12, backgroundColor: tokens.border }} />
          <Pressable onPress={props.onOpenConversationMode} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Text style={{ fontFamily: tokens.fontStrong, fontSize: 13, color: tokens.text, fontWeight: "600" }}>{props.modeLabel}</Text>
            <Feather name="chevron-down" size={14} color={tokens.textMuted} />
          </Pressable>
          <View style={{ width: 1, height: 12, backgroundColor: tokens.border }} />
          <Pressable style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Feather name="shield" size={12} color={tokens.textMuted} />
            <Text style={{ fontFamily: tokens.fontStrong, fontSize: 12, color: tokens.textMuted, fontWeight: "600" }}>Full</Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <Pressable onPress={props.onOpenCompose}>
            <Feather name="maximize-2" size={16} color={tokens.textMuted} />
          </Pressable>
        </View>
      </View>

      <View style={{ 
        flexDirection: "row", 
        alignItems: "flex-end", 
        gap: 8, 
        backgroundColor: tokens.mode === "light" ? "rgba(255,255,255,0.8)" : "rgba(30,41,59,0.5)",
        borderColor: tokens.border, 
        borderWidth: 1, 
        borderRadius: 24, 
        paddingLeft: 4, 
        paddingRight: 4, 
        paddingBottom: 4, 
        paddingTop: 4 
      }}>
        {/* Attachment Plus Button */}
        <Pressable 
          onPress={props.onOpenAddContext} 
          style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "transparent", marginBottom: 2 }}
        >
          <Feather name="plus" size={20} color={tokens.textMuted} />
        </Pressable>

        <Field
          multiline
          numberOfLines={3}
          onChangeText={props.onChangeDraft}
          placeholder="Ask Flaude..."
          style={{ flex: 1, maxHeight: 136, minHeight: 40, borderTopWidth: 0, borderBottomWidth: 0, borderLeftWidth: 0, borderRightWidth: 0, paddingHorizontal: 4, paddingVertical: 10, textAlignVertical: "center", backgroundColor: "transparent" }}
          value={props.draft}
        />

        {/* Action Buttons Right */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 2 }}>
          {props.draft.length === 0 ? (
            <Pressable style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" }}>
              <Feather name="mic" size={18} color={tokens.textMuted} />
            </Pressable>
          ) : null}
          <Pressable 
            disabled={!props.canSubmit} 
            onPress={props.onSubmit} 
            style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: props.canSubmit ? tokens.primaryButton : "transparent", opacity: props.canSubmit ? 1 : 0.5 }}
          >
            <Feather name="arrow-up" size={18} color={props.canSubmit ? tokens.primaryButtonText : tokens.textMuted} />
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
