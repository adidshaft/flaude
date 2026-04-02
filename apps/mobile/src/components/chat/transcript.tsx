import { useMemo, type ReactNode } from "react";
import { Text, View } from "react-native";
import { InlineRow, Muted, Pill, useThemeStyles } from "../primitives";
import {
  buildAssistantArtifactSummary,
  buildTranscriptBlocks,
  extractFileReferences,
  getTranscriptCodeBlockKind,
} from "../../lib/chat-transcript";

export function AssistantMessageContent({
  content,
  streaming = false,
}: {
  content: string;
  streaming?: boolean;
}) {
  const { tokens } = useThemeStyles();
  const artifactSummary = useMemo(() => buildAssistantArtifactSummary(content), [content]);
  const blocks = useMemo(() => buildTranscriptBlocks(content), [content]);
  const fileReferences = useMemo(() => extractFileReferences(content), [content]);
  const sectionTitles = useMemo(
    () =>
      Array.from(
        new Set(
          blocks
            .map((block) => ("title" in block ? block.title : null))
            .filter((value): value is string => Boolean(value)),
        ),
      ).slice(0, 3),
    [blocks],
  );
  const summarizedPaths = new Set(artifactSummary.files.map((file) => file.path));
  const unsummarizedFileReferences = fileReferences.filter((reference) => !summarizedPaths.has(reference));

  return (
    <View style={{ gap: 10 }}>
      {sectionTitles.length || unsummarizedFileReferences.length ? (
        <InlineRow>
          {sectionTitles.map((title) => (
            <Pill key={title} tone="primary">
              {title}
            </Pill>
          ))}
          {unsummarizedFileReferences.map((reference) => (
            <Pill key={reference} tone="neutral">
              {reference}
            </Pill>
          ))}
        </InlineRow>
      ) : null}

      {artifactSummary.files.length || artifactSummary.commands.length || artifactSummary.resultHighlights.length ? (
        <View style={{ gap: 8 }}>
          {artifactSummary.files.length ? (
            <ArtifactGroup title="Files">
              {artifactSummary.files.map((file) => (
                <View
                  key={`${file.action}:${file.path}`}
                  style={{
                    alignItems: "center",
                    backgroundColor: tokens.cardSubtle,
                    borderColor: tokens.border,
                    borderRadius: 12,
                    borderWidth: 1,
                    flexDirection: "row",
                    gap: 8,
                    paddingHorizontal: 10,
                    paddingVertical: 8,
                  }}
                >
                  <Pill tone={file.action === "referenced" ? "neutral" : "primary"}>{file.action}</Pill>
                  <Text
                    style={{
                      color: tokens.text,
                      flex: 1,
                      fontFamily: tokens.fontMono,
                      fontSize: 12,
                      lineHeight: 17,
                    }}
                  >
                    {file.path}
                  </Text>
                </View>
              ))}
            </ArtifactGroup>
          ) : null}

          {artifactSummary.commands.length ? (
            <ArtifactGroup title="Commands">
              {artifactSummary.commands.map((command) => (
                <View
                  key={command}
                  style={{
                    backgroundColor: tokens.terminalBackground,
                    borderColor: tokens.terminalBorder,
                    borderRadius: 12,
                    borderWidth: 1,
                    paddingHorizontal: 10,
                    paddingVertical: 8,
                  }}
                >
                  <Text
                    style={{
                      color: tokens.terminalText,
                      fontFamily: tokens.fontMono,
                      fontSize: 12,
                      lineHeight: 17,
                    }}
                  >
                    {command}
                  </Text>
                </View>
              ))}
            </ArtifactGroup>
          ) : null}

          {artifactSummary.resultHighlights.length ? (
            <ArtifactGroup title="Results">
              <InlineRow>
                {artifactSummary.resultHighlights.map((highlight) => (
                  <Pill key={highlight} tone={highlight.toLowerCase().includes("failed") ? "danger" : "success"}>
                    {highlight}
                  </Pill>
                ))}
              </InlineRow>
            </ArtifactGroup>
          ) : null}
        </View>
      ) : null}

      {blocks.map((block, index) => {
        if (block.kind === "code") {
          if (getTranscriptCodeBlockKind(block.language, block.code) === "diff") {
            return <DiffPreviewBlock code={block.code} key={`code:${index}`} language={block.language} />;
          }

          return (
            <View
              key={`code:${index}`}
              style={{
                backgroundColor: tokens.terminalBackground,
                borderColor: tokens.terminalBorder,
                borderRadius: 12,
                borderWidth: 1,
                gap: 6,
                paddingHorizontal: 10,
                paddingVertical: 8,
              }}
            >
              {block.language ? <Muted mono>{block.language}</Muted> : null}
              <Text
                style={{
                  color: tokens.terminalText,
                  fontFamily: tokens.fontMono,
                  fontSize: 12,
                  lineHeight: 18,
                }}
              >
                {block.code}
              </Text>
            </View>
          );
        }

        return (
          <View key={`${block.kind}:${index}`} style={{ gap: 6 }}>
            {block.title ? (
              <Text
                style={{
                  color: tokens.text,
                  fontFamily: tokens.fontStrong,
                  fontSize: 13,
                  fontWeight: "700",
                }}
              >
                {block.title}
              </Text>
            ) : null}
            {block.kind === "paragraph" ? (
              <Text
                style={{
                  color: tokens.text,
                  fontFamily: tokens.fontProse,
                  fontSize: 14,
                  lineHeight: 20,
                }}
              >
                {block.text}
              </Text>
            ) : (
              <View style={{ gap: 6 }}>
                {block.items.map((item, itemIndex) => (
                  <View key={`${block.kind}:${index}:${itemIndex}`} style={{ flexDirection: "row", gap: 8 }}>
                    <Text
                      style={{
                        color: tokens.textMuted,
                        fontFamily: tokens.fontStrong,
                        fontSize: 13,
                        lineHeight: 21,
                      }}
                    >
                      {block.kind === "numbered_list" ? `${itemIndex + 1}.` : "•"}
                    </Text>
                    <Text
                      style={{
                        color: tokens.text,
                        flex: 1,
                        fontFamily: tokens.fontProse,
                        fontSize: 14,
                        lineHeight: 20,
                      }}
                    >
                      {item}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        );
      })}

      {streaming ? <Muted>Streaming into the durable transcript…</Muted> : null}
    </View>
  );
}

function DiffPreviewBlock({
  code,
  language,
}: {
  code: string;
  language: string | null;
}) {
  const { tokens } = useThemeStyles();
  const lines = code.split("\n");
  const previewLines = lines.slice(0, 12);
  const remainingLineCount = Math.max(0, lines.length - previewLines.length);

  return (
    <View
      style={{
        backgroundColor: tokens.cardSubtle,
        borderColor: tokens.border,
        borderRadius: 12,
        borderWidth: 1,
        gap: 6,
        paddingHorizontal: 10,
        paddingVertical: 8,
      }}
    >
      <InlineRow>
        <Pill tone="primary">diff preview</Pill>
        {language ? <Muted mono>{language}</Muted> : null}
      </InlineRow>
      {previewLines.map((line, index) => {
        const tone = getDiffLineTone(line);
        return (
          <Text
            key={`${line}:${index}`}
            style={{
              color:
                tone === "added"
                  ? tokens.pillSuccessText
                  : tone === "removed"
                    ? tokens.pillDangerText
                    : tokens.textMuted,
              fontFamily: tokens.fontMono,
              fontSize: 12,
              lineHeight: 18,
            }}
          >
            {line || " "}
          </Text>
        );
      })}
      {remainingLineCount > 0 ? (
        <Muted>{remainingLineCount} more diff line{remainingLineCount === 1 ? "" : "s"} hidden in preview.</Muted>
      ) : null}
    </View>
  );
}

function ArtifactGroup({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}) {
  const { tokens } = useThemeStyles();

  return (
    <View style={{ gap: 6 }}>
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
        {title}
      </Text>
      {children}
    </View>
  );
}

function getDiffLineTone(line: string) {
  const trimmed = line.trimStart();
  if (trimmed.startsWith("+++") || trimmed.startsWith("---") || trimmed.startsWith("@@")) {
    return "context";
  }
  if (trimmed.startsWith("+")) {
    return "added";
  }
  if (trimmed.startsWith("-")) {
    return "removed";
  }
  return "context";
}
