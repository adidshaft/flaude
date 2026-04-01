export type TranscriptBlock =
  | { items: string[]; kind: "bullet_list" | "numbered_list"; title: string | null }
  | { code: string; kind: "code"; language: string | null }
  | { kind: "paragraph"; text: string; title: string | null };

const FILE_REFERENCE_PATTERN =
  /`([^`\n]+?\.(?:tsx|ts|jsx|js|json|md|html|css|yaml|yml|sh))`|((?:[A-Za-z0-9_.()[\]-]+\/)+[A-Za-z0-9_.()[\]-]+\.(?:tsx|ts|jsx|js|json|md|html|css|yaml|yml|sh))|\b([A-Za-z0-9_.()[\]-]+\.(?:tsx|ts|jsx|js|json|md|html|css|yaml|yml|sh))\b/g;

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
