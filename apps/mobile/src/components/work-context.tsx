import { Pressable, Text, View } from "react-native";
import {
  ActionButton,
  BottomCardModal,
  Card,
  Divider,
  Field,
  Heading,
  InlineRow,
  ListRow,
  Muted,
  Pill,
  useThemeStyles,
} from "./primitives";

type Tone = "danger" | "neutral" | "primary" | "success" | "warning";

export type ContextSummaryItem = {
  detail?: string;
  label: string;
  onPress?: () => void;
  statusLabel?: string;
  statusTone?: Tone;
  value: string;
};

export type ContextSelectorOption = {
  detail?: string;
  disabled?: boolean;
  id: string;
  label?: string;
  labelTone?: Tone;
  meta?: string;
  title: string;
};

export function WorkContextCard({
  actions,
  detail,
  items,
  title = "Current context",
}: {
  actions?: React.ReactNode;
  detail?: string;
  items: ContextSummaryItem[];
  title?: string;
}) {
  return (
    <Card compact variant="subtle">
      <Heading level={3}>{title}</Heading>
      {detail ? <Muted>{detail}</Muted> : null}
      {items.map((item) => (
        <ListRow
          key={item.label}
          accessory={
            item.statusLabel ? <Pill tone={item.statusTone ?? "neutral"}>{item.statusLabel}</Pill> : undefined
          }
          detail={item.detail}
          leading={<Pill tone="neutral">{item.label}</Pill>}
          onPress={item.onPress}
          title={item.value}
        />
      ))}
      {actions ? <InlineRow>{actions}</InlineRow> : null}
    </Card>
  );
}

export function ContextSelectorModal({
  detail,
  emptyDetail,
  emptyTitle = "Nothing to pick yet",
  onClose,
  onSearchChange,
  onSelect,
  options,
  searchPlaceholder,
  searchValue,
  selectedId,
  title,
  visible,
}: {
  detail?: string;
  emptyDetail?: string;
  emptyTitle?: string;
  onClose: () => void;
  onSearchChange?: (value: string) => void;
  onSelect: (optionId: string) => void;
  options: ContextSelectorOption[];
  searchPlaceholder?: string;
  searchValue?: string;
  selectedId?: string | null;
  title: string;
  visible: boolean;
}) {
  return (
    <BottomCardModal
      actions={
        <InlineRow>
          <ActionButton onPress={onClose} tone="secondary">
            Done
          </ActionButton>
        </InlineRow>
      }
      detail={detail}
      onClose={onClose}
      title={title}
      visible={visible}
    >
      {typeof searchValue === "string" && onSearchChange ? (
        <Field
          autoCapitalize="none"
          onChangeText={onSearchChange}
          placeholder={searchPlaceholder ?? "Search"}
          value={searchValue}
        />
      ) : null}
      {options.length === 0 ? (
        <Card compact variant="subtle">
          <Heading level={3}>{emptyTitle}</Heading>
          {emptyDetail ? <Muted>{emptyDetail}</Muted> : null}
        </Card>
      ) : null}
      {options.map((option) => (
        <ListRow
          key={option.id}
          accessory={
            <InlineRow>
              {option.label ? <Pill tone={option.labelTone ?? "neutral"}>{option.label}</Pill> : null}
              {selectedId === option.id ? <Pill tone="primary">selected</Pill> : null}
            </InlineRow>
          }
          detail={[option.detail, option.meta].filter((value): value is string => Boolean(value)).join(" · ")}
          onPress={option.disabled ? undefined : () => onSelect(option.id)}
          title={option.title}
        />
      ))}
    </BottomCardModal>
  );
}

export function ContextChip({
  label,
  onPress,
  tone = "neutral",
  value,
}: {
  label: string;
  onPress?: () => void;
  tone?: Tone;
  value: string;
}) {
  const { tokens } = useThemeStyles();

  const content = (
    <View
      style={{
        backgroundColor: tokens.cardSubtle,
        borderColor: tokens.border,
        borderRadius: 16,
        borderWidth: 1,
        gap: 4,
        minWidth: 120,
        paddingHorizontal: 12,
        paddingVertical: 10,
      }}
    >
      <Text
        style={{
          color: tokens.textMuted,
          fontFamily: tokens.fontStrong,
          fontSize: 11,
          fontWeight: "600",
          letterSpacing: 0.4,
          textTransform: "uppercase",
        }}
      >
        {label}
      </Text>
      <InlineRow>
        <Text
          numberOfLines={1}
          style={{
            color: tokens.text,
            flexShrink: 1,
            fontFamily: tokens.fontStrong,
            fontSize: 14,
            fontWeight: "700",
          }}
        >
          {value}
        </Text>
        <Pill tone={tone}>{onPress ? "change" : "current"}</Pill>
      </InlineRow>
    </View>
  );

  if (!onPress) {
    return content;
  }

  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      {content}
    </Pressable>
  );
}

export function ContextChipRow({
  chips,
  detail,
  showHelperText = true,
  title = "Current context",
}: {
  chips: Array<{ label: string; onPress?: () => void; tone?: Tone; value: string }>;
  detail?: string;
  showHelperText?: boolean;
  title?: string;
}) {
  return (
    <Card compact variant="subtle">
      <Heading level={3}>{title}</Heading>
      {detail ? <Muted>{detail}</Muted> : null}
      <InlineRow>
        {chips.map((chip) => (
          <ContextChip
            key={`${chip.label}:${chip.value}`}
            label={chip.label}
            onPress={chip.onPress}
            tone={chip.tone}
            value={chip.value}
          />
        ))}
      </InlineRow>
      {showHelperText ? (
        <>
          <Divider />
          <Muted>Selectors stay consistent across chat, terminal, and projects so context changes take less effort on a phone.</Muted>
        </>
      ) : null}
    </Card>
  );
}
