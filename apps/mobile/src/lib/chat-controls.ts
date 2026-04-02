import type {
  ApiChatSessionSummary,
  ApiJob,
  ApiProjectSummary,
  ApiProviderCatalogEntry,
  ApiTerminalSession,
} from "./api";
import { buildJobSummary } from "./jobs";
import { getProviderAvailabilityLabel, getProviderRequestPathLabel } from "./provider-readiness";
import { resolveLinkedTerminalJumpTarget } from "./chat-workspace";

export type ConversationMode = "planning" | "fast";

export type AddContextOption = {
  detail: string;
  disabled?: boolean;
  id: "media" | "mentions" | "workflows";
  title: string;
};

export function getConversationModeLabel(mode: ConversationMode) {
  return mode === "fast" ? "Fast" : "Planning";
}

export function getConversationModeSummary(mode: ConversationMode) {
  return mode === "fast"
    ? "Direct execution bias, shorter working set, and lower-latency replies."
    : "Deeper planning bias, larger working set, and fuller multi-step responses.";
}

export function getConversationModeCapabilityHint(mode: ConversationMode) {
  return mode === "fast" ? "Fast turn" : "Deep reasoning";
}

export function getConversationModeCostHint(mode: ConversationMode) {
  return mode === "fast" ? "Lower spend bias" : "Higher spend possible";
}

export function getConversationModeRuntimeTruth(mode: ConversationMode) {
  return mode === "fast"
    ? "Fast currently narrows prompt/runtime budget. It is not a provider-native low-latency switch."
    : "Planning currently expands prompt/runtime budget. It is not a provider-native reasoning control."
}

export function getModelCostClass(costTier: ApiProviderCatalogEntry["costTier"]) {
  switch (costTier) {
    case "low":
      return "Cheap";
    case "medium":
      return "Balanced";
    case "high":
      return "Expensive";
    default:
      return "Balanced";
  }
}

export function getModelSpeedHint(provider: ApiProviderCatalogEntry) {
  if (provider.costTier === "low") {
    return "Faster";
  }
  if (provider.capabilities.maxInputTokens >= 400_000) {
    return "Deeper";
  }
  return "Balanced";
}

export function getCompactModelLabel(provider: ApiProviderCatalogEntry | null) {
  if (!provider) {
    return "Choose model";
  }

  switch (provider.providerId) {
    case "mock":
      return "Mock Ship Fast";
    case "openai":
      return "GPT-5.4";
    case "anthropic":
      return "Claude Sonnet";
    case "gemini":
      return "Gemini 2.5 Pro";
    default:
      return provider.label;
  }
}

export function getModelMetadataLine(provider: ApiProviderCatalogEntry | null) {
  if (!provider) {
    return "Pick a provider and model for this thread.";
  }

  return [
    getModelCostClass(provider.costTier),
    getModelSpeedHint(provider),
    getProviderAvailabilityLabel(provider.readiness),
    getProviderRequestPathLabel(provider.readiness.requestPath),
  ].join(" · ");
}

type AddContextInput = {
  jobs: ApiJob[] | null | undefined;
  linkedTerminalSessions: ApiTerminalSession[];
  selectedChatSession: ApiChatSessionSummary | null;
  selectedProject: ApiProjectSummary | null;
};

export function buildAddContextOptions({
  jobs,
  linkedTerminalSessions,
  selectedChatSession,
  selectedProject,
}: AddContextInput): AddContextOption[] {
  const latestWorkflow = [...(jobs ?? [])]
    .filter(
      (job) =>
        job.projectId === selectedProject?.id &&
        (job.type === "build" || job.type === "deploy" || job.type === "sandbox_command"),
    )
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())[0];

  return [
    {
      detail:
        selectedProject || selectedChatSession || linkedTerminalSessions.length
          ? "Insert the current project, thread, and most relevant CLI lane as explicit text context."
          : "Open or create a thread first so Flaude has project or CLI context to reference.",
      disabled: !selectedProject && !selectedChatSession && linkedTerminalSessions.length === 0,
      id: "mentions",
      title: "Mentions",
    },
    {
      detail: latestWorkflow
        ? "Insert the latest run, build, or deploy summary into the draft."
        : "No recent workflow state is available for this thread yet.",
      disabled: !latestWorkflow,
      id: "workflows",
      title: "Workflows",
    },
    {
      detail: "Media upload is not available from the mobile chat composer in this beta.",
      disabled: true,
      id: "media",
      title: "Media",
    },
  ];
}

export function appendContextSnippet(
  currentDraft: string,
  optionId: AddContextOption["id"],
  {
    jobs,
    linkedTerminalSessions,
    selectedChatSession,
    selectedProject,
  }: AddContextInput,
) {
  const snippets: string[] = [];
  const linkedTerminalSession = resolveLinkedTerminalJumpTarget(linkedTerminalSessions).session;
  if (optionId === "mentions") {
    if (selectedProject) {
      snippets.push(`Project context: ${selectedProject.name} (${selectedProject.type}).`);
    }
    if (selectedChatSession) {
      snippets.push(`Thread context: ${selectedChatSession.title}.`);
    }
    if (linkedTerminalSession) {
      snippets.push(`Linked CLI context: ${linkedTerminalSession.title} (${linkedTerminalSession.status}).`);
    }
  }

  if (optionId === "workflows") {
    const latestWorkflow = [...(jobs ?? [])]
      .filter(
        (job) =>
          job.projectId === selectedProject?.id &&
          (job.type === "build" || job.type === "deploy" || job.type === "sandbox_command"),
      )
      .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())[0];
    if (latestWorkflow) {
      snippets.push(`Workflow context: ${buildJobSummary(latestWorkflow)} (${latestWorkflow.status}).`);
    }
  }

  if (!snippets.length) {
    return currentDraft;
  }

  const trimmedDraft = currentDraft.trimEnd();
  const prefix = trimmedDraft.length > 0 ? `${trimmedDraft}\n\n` : "";
  return `${prefix}${snippets.join("\n")}`;
}
