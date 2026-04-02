export type TranscriptBlock =
  | { items: string[]; kind: "bullet_list" | "numbered_list"; title: string | null }
  | { code: string; kind: "code"; language: string | null }
  | { kind: "paragraph"; text: string; title: string | null };

export type AssistantArtifactFile = {
  action: "added" | "compared" | "created" | "edited" | "referenced" | "removed" | "reviewed" | "saved";
  path: string;
};

export type AssistantArtifactSummary = {
  commands: string[];
  files: AssistantArtifactFile[];
  resultHighlights: string[];
};

export type TranscriptCodeBlockKind = "code" | "diff";

export function buildTranscriptWindow<T>(items: T[] | null | undefined, limit = 6) {
  const boundedLimit = Math.max(1, limit);
  const entries = items ?? [];
  const visibleItems = entries.slice(-boundedLimit);

  return {
    hiddenCount: Math.max(entries.length - visibleItems.length, 0),
    totalCount: entries.length,
    visibleItems,
  };
}

const FILE_REFERENCE_PATTERN =
  /`([^`\n]+?\.(?:tsx|ts|jsx|js|json|md|html|css|yaml|yml|sh))`|((?:[A-Za-z0-9_.()[\]-]+\/)+[A-Za-z0-9_.()[\]-]+\.(?:tsx|ts|jsx|js|json|md|html|css|yaml|yml|sh))|\b([A-Za-z0-9_.()[\]-]+\.(?:tsx|ts|jsx|js|json|md|html|css|yaml|yml|sh))\b/g;
const COMMAND_INLINE_PATTERN = /`([^`\n]+)`/g;
const COMMAND_PREFIXES = ["bun ", "cat ", "find ", "git ", "ls", "npm ", "npx ", "pnpm ", "pwd", "rg ", "sed ", "yarn "];
const RESULT_HIGHLIGHT_PATTERNS = [
  { label: "Tests passed", pattern: /\b(?:tests?|vitest)\s+(?:passed|green)\b/i },
  { label: "Tests failed", pattern: /\b(?:tests?|vitest)\s+failed\b/i },
  { label: "Typecheck passed", pattern: /\btypecheck\s+passed\b/i },
  { label: "Typecheck failed", pattern: /\btypecheck\s+failed\b/i },
  { label: "Build passed", pattern: /\bbuild\s+(?:passed|succeeded)\b/i },
  { label: "Build failed", pattern: /\bbuild\s+failed\b/i },
  { label: "Package ready", pattern: /\bpackage\s+ready\b/i },
  { label: "Package failed", pattern: /\bpackage\s+(?:failed|needs retry)\b/i },
  { label: "Deploy ready", pattern: /\bdeploy(?:ment)?\s+(?:ready|succeeded)\b/i },
  { label: "Deploy failed", pattern: /\bdeploy(?:ment)?\s+failed\b/i },
  { label: "Preview ready", pattern: /\bpreview\s+ready\b/i },
] as const;
const FILE_ACTIONS = [
  { label: "edited", verb: "updated" },
  { label: "edited", verb: "edited" },
  { label: "saved", verb: "saved" },
  { label: "created", verb: "created" },
  { label: "added", verb: "added" },
  { label: "removed", verb: "removed" },
  { label: "removed", verb: "deleted" },
  { label: "reviewed", verb: "reviewed" },
  { label: "reviewed", verb: "inspected" },
  { label: "reviewed", verb: "checked" },
  { label: "compared", verb: "compared" },
] as const;

export function buildTranscriptBlocks(content: string): TranscriptBlock[] {
  const normalized = content.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return [];
  }

  const segments = normalized.split(/```/);
  const blocks: TranscriptBlock[] = [];

  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index]?.trim();
    if (!segment) {
      continue;
    }

    if (index % 2 === 1) {
      const [firstLine, ...rest] = segment.split("\n");
      const language = firstLine && !firstLine.includes(" ") ? firstLine.trim() : null;
      const code = language ? rest.join("\n").trim() : segment;
      blocks.push({
        code: code.trim(),
        kind: "code",
        language,
      });
      continue;
    }

    blocks.push(...buildTextBlocks(segment));
  }

  return blocks;
}

export function extractFileReferences(content: string) {
  const references: string[] = [];

  for (const match of content.matchAll(FILE_REFERENCE_PATTERN)) {
    const reference = (match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (!reference || !shouldAddFileReference(references, reference)) {
      continue;
    }

    references.push(reference);
    if (references.length >= 4) {
      return references;
    }
  }

  return references;
}

export function extractCommandReferences(content: string) {
  const commands: string[] = [];
  const blocks = buildTranscriptBlocks(content);

  for (const block of blocks) {
    if (block.kind !== "code" || getTranscriptCodeBlockKind(block.language, block.code) === "diff") {
      continue;
    }

    const lines = block.code
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    for (const line of lines) {
      if (!looksLikeCommand(line) || commands.includes(line)) {
        continue;
      }

      commands.push(line);
      if (commands.length >= 3) {
        return commands;
      }
    }
  }

  for (const match of content.matchAll(COMMAND_INLINE_PATTERN)) {
    const inlineCommand = (match[1] ?? "").trim();
    if (!looksLikeCommand(inlineCommand) || commands.includes(inlineCommand)) {
      continue;
    }

    commands.push(inlineCommand);
    if (commands.length >= 3) {
      return commands;
    }
  }

  return commands;
}

export function buildAssistantArtifactSummary(content: string): AssistantArtifactSummary {
  const files = extractFileReferences(content).map((path) => ({
    action: inferFileAction(content, path),
    path,
  }));
  const dedupedFiles = Array.from(
    new Map(files.map((file) => [file.path, file])).values(),
  ).slice(0, 4);
  const resultHighlights = RESULT_HIGHLIGHT_PATTERNS.filter(({ pattern }) => pattern.test(content)).map(
    ({ label }) => label,
  );

  return {
    commands: extractCommandReferences(content),
    files: dedupedFiles,
    resultHighlights,
  };
}

export function getTranscriptCodeBlockKind(
  language: string | null,
  code: string,
): TranscriptCodeBlockKind {
  const normalizedLanguage = language?.trim().toLowerCase() ?? null;
  if (normalizedLanguage === "diff" || normalizedLanguage === "patch") {
    return "diff";
  }

  const lines = code
    .split("\n")
    .map((line) => line.trimEnd())
    .filter(Boolean);

  if (lines.length < 2) {
    return "code";
  }

  const diffLikeLineCount = lines.filter((line) => {
    const trimmed = line.trimStart();
    return (
      trimmed.startsWith("@@") ||
      trimmed.startsWith("diff ") ||
      trimmed.startsWith("index ") ||
      trimmed.startsWith("---") ||
      trimmed.startsWith("+++") ||
      trimmed.startsWith("+") ||
      trimmed.startsWith("-")
    );
  }).length;

  return diffLikeLineCount >= Math.min(lines.length, 3) ? "diff" : "code";
}

function shouldAddFileReference(references: string[], reference: string) {
  if (references.includes(reference)) {
    return false;
  }

  if (!reference.includes("/")) {
    return !references.some((existingReference) => existingReference.endsWith(`/${reference}`));
  }

  const basename = reference.split("/").at(-1);
  if (!basename) {
    return false;
  }

  const basenameIndex = references.findIndex(
    (existingReference) => existingReference === basename && !existingReference.includes("/"),
  );
  if (basenameIndex >= 0) {
    references.splice(basenameIndex, 1);
  }

  return true;
}

function looksLikeCommand(text: string) {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 140 || trimmed.includes("  ")) {
    return false;
  }

  return COMMAND_PREFIXES.some((prefix) => trimmed === prefix.trim() || trimmed.startsWith(prefix));
}

function inferFileAction(content: string, reference: string): AssistantArtifactFile["action"] {
  const index = content.indexOf(`\`${reference}\``) >= 0 ? content.indexOf(`\`${reference}\``) : content.indexOf(reference);
  if (index < 0) {
    return "referenced";
  }

  const prefix = content
    .slice(Math.max(0, index - 36), index)
    .toLowerCase()
    .replace(/[`\s()[\],.:;-]+$/g, "")
    .trim();

  const matchedAction = FILE_ACTIONS.find(({ verb }) => prefix.endsWith(verb));
  return matchedAction?.label ?? "referenced";
}

function buildTextBlocks(segment: string): TranscriptBlock[] {
  const blocks: TranscriptBlock[] = [];
  const lines = segment.split("\n");
  let pendingTitle: string | null = null;
  let paragraphLines: string[] = [];
  let listItems: string[] = [];
  let listKind: "bullet_list" | "numbered_list" | null = null;

  function flushParagraph() {
    if (!paragraphLines.length) {
      return;
    }
    blocks.push({
      kind: "paragraph",
      text: paragraphLines.join(" ").trim(),
      title: pendingTitle,
    });
    paragraphLines = [];
    pendingTitle = null;
  }

  function flushList() {
    if (!listItems.length || !listKind) {
      return;
    }
    blocks.push({
      items: [...listItems],
      kind: listKind,
      title: pendingTitle,
    });
    listItems = [];
    listKind = null;
    pendingTitle = null;
  }

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }

    const title = extractSectionTitle(line);
    if (title) {
      flushParagraph();
      flushList();
      pendingTitle = title;
      continue;
    }

    const bulletMatch = line.match(/^[-*]\s+(.+)$/);
    if (bulletMatch) {
      flushParagraph();
      if (listKind && listKind !== "bullet_list") {
        flushList();
      }
      listKind = "bullet_list";
      listItems.push(bulletMatch[1].trim());
      continue;
    }

    const numberedMatch = line.match(/^\d+\.\s+(.+)$/);
    if (numberedMatch) {
      flushParagraph();
      if (listKind && listKind !== "numbered_list") {
        flushList();
      }
      listKind = "numbered_list";
      listItems.push(numberedMatch[1].trim());
      continue;
    }

    if (listItems.length) {
      flushList();
    }
    paragraphLines.push(line);
  }

  flushParagraph();
  flushList();
  return blocks;
}

function extractSectionTitle(line: string) {
  if (/^#{1,3}\s+/.test(line)) {
    return line.replace(/^#{1,3}\s+/, "").trim();
  }

  if (/^\*\*[^*]+\*\*$/.test(line)) {
    return line.slice(2, -2).trim();
  }

  if (/^[A-Z][A-Za-z0-9 /&+-]{1,36}:$/.test(line) && !line.includes("/")) {
    return line.slice(0, -1).trim();
  }

  return null;
}
