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
  const draftSummary = getComposeDraftSummary(props.draft);

  return (
    <BottomDock>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <InlineRow>
          <ComposerControlChip
            icon="sliders"
            onPress={props.onOpenConversationMode}
            text={props.modeLabel}
          />
          <ComposerControlChip icon="cpu" onPress={props.onOpenModel} text={props.modelLabel} />
          <ComposerControlChip icon="plus-circle" onPress={props.onOpenAddContext} text="Add context" />
          <ComposerControlChip
            icon="maximize-2"
            onPress={props.onOpenCompose}
            text={getComposeActionLabel(props.draft)}
          />
        </InlineRow>
      </ScrollView>
      <InlineRow>
        <Pill tone="neutral">{props.modeBiasLabel}</Pill>
        {props.modelCostLabel ? <Pill tone="neutral">{props.modelCostLabel}</Pill> : null}
        {props.modelAvailabilityLabel ? (
          <Pill tone={props.modelAvailabilityTone ?? "neutral"}>{props.modelAvailabilityLabel}</Pill>
        ) : null}
      </InlineRow>
      <InlineRow>
        {props.projectName ? <Pill tone="neutral">{props.projectName}</Pill> : null}
        <Pill tone={props.threadStateLabel === "durable thread" ? "primary" : "neutral"}>
          {props.threadStateLabel}
        </Pill>
        {!props.draftRestored ? <Muted>Restoring draft...</Muted> : null}
        {props.updatingThreadPreferences ? <Muted>Updating thread controls...</Muted> : null}
      </InlineRow>
      {props.controlMessage ? <Muted>{props.controlMessage}</Muted> : null}
      {props.modelMetadataLine ? <Muted>{props.modelMetadataLine}</Muted> : null}
      <Muted>{props.runtimeTruth}</Muted>
      <View style={{ alignItems: "flex-end", flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1, gap: 6 }}>
          <Field
            multiline
            numberOfLines={3}
            onChangeText={props.onChangeDraft}
            placeholder="Tell Flaude what to inspect, code, or run in natural language..."
            style={{ maxHeight: 136, minHeight: 84, textAlignVertical: "top" }}
            value={props.draft}
          />
          <InlineRow>
            <Muted>{draftSummary.lineLabel} in draft</Muted>
            <Muted>Draft stays with this lane until you send or clear it.</Muted>
          </InlineRow>
        </View>
        <ActionButton disabled={!props.canSubmit} onPress={props.onSubmit} size="compact">
          {props.sending ? "..." : "Send"}
        </ActionButton>
      </View>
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

            <Card compact variant="subtle">
              <InlineRow>
                <Pill tone="neutral">{focusStateLabel}</Pill>
                {props.projectName ? (
                  <Pill tone="primary">{props.projectName}</Pill>
                ) : (
                  <Pill tone="neutral">Workspace-wide</Pill>
                )}
                <Pill tone="neutral">{props.modeLabel}</Pill>
                <Pill tone={props.modelAvailabilityTone ?? "neutral"}>{props.modelLabel}</Pill>
                {props.modelAvailabilityLabel ? (
                  <Pill tone={props.modelAvailabilityTone ?? "neutral"}>{props.modelAvailabilityLabel}</Pill>
                ) : null}
              </InlineRow>
              <Muted>
                Use this lane for architecture prompts, task specs, and longer multi-step instructions without
                dropping the current thread context.
              </Muted>
              <InlineRow>
                <ComposerControlChip
                  icon="sliders"
                  onPress={props.onOpenConversationMode}
                  text={props.modeLabel}
                />
                <ComposerControlChip icon="cpu" onPress={props.onOpenModel} text={props.modelLabel} />
                <ComposerControlChip icon="plus-circle" onPress={props.onOpenAddContext} text="Add context" />
              </InlineRow>
            </Card>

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
                <Muted>Closing this view keeps the draft, mode, model, and context on the same thread.</Muted>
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
