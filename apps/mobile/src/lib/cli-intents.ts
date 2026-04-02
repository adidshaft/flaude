import type { ApiJob, ApiProviderCatalogEntry } from "./api";
import { getProviderDisplayName } from "./provider-readiness";

export type CliComposerMode = "command" | "intent";
export type CliCommandSuggestionRisk = "safe" | "review" | "blocked";

export type CliCommandSuggestion = {
  command: string;
  rationale: string | null;
  risk: CliCommandSuggestionRisk;
};

const ACTIVE_JOB_STATUSES = new Set(["awaiting_input", "canceling", "queued", "running"]);

function normalizeText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeRisk(value: unknown, hasCommand: boolean): CliCommandSuggestionRisk {
  if (value === "safe" || value === "review" || value === "blocked") {
    return value;
  }
  return hasCommand ? "review" : "blocked";
}

function parseJsonSuggestion(value: string) {
  const normalized = value
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const match = normalized.match(/\{[\s\S]*\}/);

  if (!match) {
    return null;
  }

  try {
    const parsed = JSON.parse(match[0]) as Record<string, unknown>;
    const command = normalizeText(parsed.command);
    const rationale = normalizeText(parsed.rationale) || null;
    return {
      command,
      rationale,
      risk: normalizeRisk(parsed.risk, command.length > 0),
    } satisfies CliCommandSuggestion;
  } catch {
    return null;
  }
}

export function buildCliCommandSuggestionPrompt(intent: string) {
  return [
    "Translate the user's request into one shell command for Flaude's constrained mobile CLI.",
    "Rules:",
    "- Return strict JSON only. No markdown, headings, or prose outside the JSON object.",
    '- Use exactly this shape: {"command":"","rationale":"","risk":"safe|review|blocked"}.',
    "- Suggest exactly one command.",
    "- The user will review the command before it runs, so do not claim you executed anything.",
    "- Prefer read-only or narrowly scoped commands when the request is ambiguous.",
    "- Do not use sudo, destructive delete commands, global machine setup, background daemons, or full-screen interactive tools.",
    '- If the request is unsafe, too broad, or too ambiguous, leave "command" empty and explain why in "rationale".',
    `User request: ${intent.trim()}`,
  ].join("\n");
}

export function getCliComposerPlaceholder(mode: CliComposerMode) {
  return mode === "intent" ? "Describe what you want to do..." : "Enter command...";
}

export function getCliComposerPrefix(mode: CliComposerMode) {
  return mode === "intent" ? "AI" : ">_";
}

export function getCliComposerHelperText(
  mode: CliComposerMode,
  provider: ApiProviderCatalogEntry | null,
) {
  if (mode === "command") {
    return "Runs exactly what you type in Flaude's constrained CLI workbench.";
  }

  if (!provider) {
    return "Natural language mode needs a live AI provider. Switch to Command or configure one in More.";
  }

  return `${getProviderDisplayName(provider.providerId)} suggests one command first. Nothing runs until you review it.`;
}

export function parseCliCommandSuggestion(value: string): CliCommandSuggestion {
  const parsed = parseJsonSuggestion(value);
  if (parsed) {
    return parsed;
  }

  const fallback = normalizeText(value);
  return {
    command: "",
    rationale: fallback || "Flaude could not prepare a safe command suggestion.",
    risk: "blocked",
  };
}

export function selectNaturalLanguageProvider(
  providers: ApiProviderCatalogEntry[] | null | undefined,
) {
  const candidates = [...(providers ?? [])].filter(
    (provider) => provider.readiness.available && provider.readiness.liveCallable && provider.readiness.requestPath === "live",
  );

  candidates.sort((left, right) => {
    if (left.status !== right.status) {
      return left.status === "enabled" ? -1 : 1;
    }
    return left.label.localeCompare(right.label);
  });

  return candidates[0] ?? null;
}

export function isCliSuggestionJobActive(job: Pick<ApiJob, "status">) {
  return ACTIVE_JOB_STATUSES.has(job.status);
}
