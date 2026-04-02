export function getComposeActionLabel(draft: string) {
  const normalized = draft.replace(/\r\n/g, "\n");
  const lineCount = Math.max(1, normalized.split("\n").length);
  return normalized.trim().length > 140 || lineCount > 3 ? "Focus compose" : "Expand";
}

export function getComposeContextLine(input: {
  projectName?: string | null;
  threadTitle?: string | null;
}) {
  return `${input.threadTitle ?? "New thread"} · ${input.projectName ?? "Workspace-wide"}`;
}

export function getComposeDraftSummary(draft: string) {
  const normalized = draft.replace(/\r\n/g, "\n");
  const trimmed = normalized.trim();
  const lineCount = Math.max(1, normalized.split("\n").length);
  const characterCount = trimmed.length;

  return {
    characterCount,
    lineCount,
    lineLabel: `${lineCount} line${lineCount === 1 ? "" : "s"}`,
  };
}
