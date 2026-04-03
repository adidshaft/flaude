import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, type Href, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Clipboard, Keyboard, KeyboardAvoidingView, Platform, SafeAreaView, ScrollView, StyleSheet, Text, View, Pressable } from "react-native";
import { Feather } from "@expo/vector-icons";
import {
  ActionButton,
  BottomCardModal,
  BottomDock,
  Card,
  Field,
  Heading,
  InlineRow,
  ListRow,
  MetricCard,
  MetricGrid,
  Muted,
  NoticeCard,
  Pill,
  ProgressBar,
  SectionTitle,
  SheetScaffold,
  TerminalLine,
  TerminalPanel,
  SideBarModal,
  useThemeStyles,
} from "../../src/components/primitives";
import { ContextSelectorModal, WorkContextCard } from "../../src/components/work-context";
import { api, type ApiTerminalSession } from "../../src/lib/api";
import {
  aiDisclosureStore,
  getAiDisclosureDetail,
  getAiDisclosurePills,
  getAiDisclosureTitle,
  isAiDisclosureRequired,
  type AiDisclosureTarget,
} from "../../src/lib/ai-disclosure";
import {
  buildCliCommandSuggestionPrompt,
  getCliComposerHelperText,
  getCliComposerPlaceholder,
  getCliComposerPrefix,
  isCliSuggestionJobActive,
  parseCliCommandSuggestion,
  selectNaturalLanguageProvider,
  type CliComposerMode,
} from "../../src/lib/cli-intents";
import { buildCliSessionGroups, buildRecentCommandSuggestions } from "../../src/lib/cli-workbench";
import { formatCompactNumber, formatRelativeTime, getJobStatusTone } from "../../src/lib/dashboard";
import { draftStore } from "../../src/lib/drafts";
import {
  getExecutionPostureLabel,
  getExecutionPostureTone,
  getExecutionRuntimeDescription,
  getRealtimeStatusDescription,
  getRealtimeStatusLabel,
  getRealtimeStatusTone,
  getRunScreenTitle,
} from "../../src/lib/execution-posture";
import {
  buildJobSummary,
  getJobAttemptSummary,
  getJobLivenessSummary,
  getJobNextAction,
  getJobRemoteSummary,
  getJobStatusLabel,
  isJobCancelRequested,
  isTerminalJobStatus,
  supportsJobPostSpawnInput,
  summarizeJobEvent,
} from "../../src/lib/jobs";
import { getProjectSurfaceSummary } from "../../src/lib/project-capabilities";
import { getProviderDisplayName } from "../../src/lib/provider-readiness";
import { getActiveJobRefetchInterval, getJobsListRefetchInterval } from "../../src/lib/query-policy";
import { useRealtimeSubscription } from "../../src/lib/realtime";
import { retryIntentStore } from "../../src/lib/retry-intents";
import { useScreenActive } from "../../src/lib/use-screen-active";
import { trackActivationCheckpoint } from "../../src/lib/activation-events";
import {
  buildRestorableSurfaceHref,
  resolveOpenTerminalSessionIds,
  resolveSelectedProjectId,
  resolveSelectedTerminalSessionId,
  resolveTerminalRouteRestore,
} from "../../src/lib/work-context";
import { useSessionStore } from "../../src/state/session";
import { getWorkspaceSelection, useWorkContextStore } from "../../src/state/work-context";

const runPresets = ["pwd", "ls", "git status", "find . -maxdepth 2 -type f"] as const;
const defaultRunCommand = "ls";
const draftPersistDelayMs = 350;
const terminalRefetchIntervalMs = 5_000;

function getRunProgress(status: string | null) {
  switch (status) {
    case "queued":
      return 0.18;
    case "running":
      return 0.62;
    case "canceling":
      return 0.76;
    case "awaiting_input":
      return 0.82;
    case "succeeded":
    case "failed":
    case "canceled":
    case "timed_out":
    case "blocked_by_policy":
      return 1;
    default:
      return 0;
  }
}

function getSessionStatusTone(
  terminalSession: ApiTerminalSession | null,
  currentJobStatus: string | null,
  cancelRequested: boolean,
) {
  if (terminalSession?.status === "archived") {
    return "neutral" as const;
  }
  if (cancelRequested) {
    return "warning" as const;
  }
  if (currentJobStatus) {
    return getJobStatusTone(currentJobStatus);
  }
  return terminalSession?.status === "running" ? ("warning" as const) : ("success" as const);
}

function getSessionStatusLabel(
  terminalSession: ApiTerminalSession | null,
  currentJobStatus: string | null,
  cancelRequested: boolean,
) {
  if (terminalSession?.status === "archived") {
    return "archived";
  }
  if (cancelRequested) {
    return "cancel requested";
  }
  if (currentJobStatus) {
    return getJobStatusLabel(currentJobStatus, {
      payload: cancelRequested ? { cancelRequestedAt: "requested" } : {},
      status: currentJobStatus,
    });
  }
  return terminalSession?.status === "running" ? "running" : "idle";
}

function getActionErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

export default function RunsScreen() {
  const { tokens } = useThemeStyles();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ jobId?: string; projectId?: string; terminalSessionId?: string }>();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const screenActive = useScreenActive("terminal");
  const workContext = useWorkContextStore((state) =>
    getWorkspaceSelection(state.selectionsByWorkspace, workspaceId),
  );
  const setProjectId = useWorkContextStore((state) => state.setProjectId);
  const setTerminalJobId = useWorkContextStore((state) => state.setTerminalJobId);
  const setTerminalSessionId = useWorkContextStore((state) => state.setTerminalSessionId);
  const setOpenTerminalSessionIds = useWorkContextStore((state) => state.setOpenTerminalSessionIds);

  const [command, setCommand] = useState(defaultRunCommand);
  const [composerMode, setComposerMode] = useState<CliComposerMode>("command");
  const [composerRestored, setComposerRestored] = useState(false);
  const [intentDraft, setIntentDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [suggestingCommand, setSuggestingCommand] = useState(false);
  const [stdinDraft, setStdinDraft] = useState("");
  const [sendingInput, setSendingInput] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [creatingSession, setCreatingSession] = useState(false);
  const [savingSession, setSavingSession] = useState(false);
  const [showAllEvents, setShowAllEvents] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [showProjectSelector, setShowProjectSelector] = useState(false);
  const [showSidebar, setShowSidebar] = useState(false);
  const [showRenameSession, setShowRenameSession] = useState(false);
  const [showAiDisclosure, setShowAiDisclosure] = useState(false);
  const [sessionTitleDraft, setSessionTitleDraft] = useState("");
  const [suggestionMessage, setSuggestionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [commandHelperSessionId, setCommandHelperSessionId] = useState<string | null>(null);
  const [copiedTerminalKey, setCopiedTerminalKey] = useState<string | null>(null);
  const pendingAiDisclosureRef = useRef<AiDisclosureTarget | null>(null);
  const selectedProjectId = workContext.projectId;
  const selectedTerminalJobId = workContext.terminalJobId;
  const selectedTerminalSessionId = workContext.terminalSessionId;
  const openTerminalSessionIds = workContext.terminalTabSessionIds;

  const overviewQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => api.fetchOverview(workspaceId!),
    queryKey: ["overview", workspaceId],
    staleTime: 30_000,
  });
  const jobsQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => api.fetchJobs(workspaceId!, { limit: 40 }),
    queryKey: ["jobs", workspaceId],
    refetchInterval: (query) => {
      const data = query.state.data as { jobs?: { status: string }[] } | undefined;
      return getJobsListRefetchInterval(screenActive, data?.jobs);
    },
  });
  const providerCatalogQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => api.fetchProviderCatalog(workspaceId),
    queryKey: ["providerCatalog", workspaceId],
    staleTime: 45_000,
  });
  const healthQuery = useQuery({
    enabled: screenActive && Boolean(selectedTerminalSessionId || selectedTerminalJobId),
    queryFn: () => api.fetchHealth(),
    queryKey: ["health"],
    retry: false,
    staleTime: 30_000,
  });
  const terminalSessionsQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => api.fetchTerminalSessions(workspaceId!, { limit: 50 }),
    queryKey: ["terminal-sessions", workspaceId],
    refetchInterval: (query) => {
      const data = query.state.data as { terminalSessions?: ApiTerminalSession[] } | undefined;
      return data?.terminalSessions?.some((terminalSession) => terminalSession.status === "running")
        ? terminalRefetchIntervalMs
        : false;
    },
  });

  const selectedTerminalSession = useMemo(
    () =>
      terminalSessionsQuery.data?.terminalSessions.find(
        (terminalSession) => terminalSession.id === selectedTerminalSessionId,
      ) ?? null,
    [selectedTerminalSessionId, terminalSessionsQuery.data?.terminalSessions],
  );

  const sessionRealtime = useRealtimeSubscription("terminal_session", selectedTerminalSessionId, {
    enabled: screenActive && Boolean(selectedTerminalSessionId),
  });
  const terminalSessionDetailQuery = useQuery({
    enabled: screenActive && Boolean(selectedTerminalSessionId),
    queryFn: () => api.fetchTerminalSession(selectedTerminalSessionId!),
    queryKey: ["terminal-session", selectedTerminalSessionId],
    refetchInterval: (query) => {
      const data = query.state.data as
        | {
            currentJob?: {
              status?: string;
            } | null;
            terminalSession?: {
              status?: string;
            };
          }
        | undefined;
      const status =
        data?.currentJob?.status ?? (data?.terminalSession?.status === "running" ? "running" : null);
      return getActiveJobRefetchInterval({
        realtimeConnected: sessionRealtime.status === "connected",
        screenActive,
        status,
      });
    },
  });
  const terminalSessionEventsQuery = useQuery({
    enabled: screenActive && Boolean(selectedTerminalSessionId),
    queryFn: () => api.fetchTerminalSessionEvents(selectedTerminalSessionId!),
    queryKey: ["terminal-session-events", selectedTerminalSessionId],
    refetchInterval: (query) => {
      const data = query.state.data as
        | {
            currentJob?: {
              status?: string;
            } | null;
            terminalSession?: {
              status?: string;
            };
          }
        | undefined;
      const status =
        data?.currentJob?.status ?? (data?.terminalSession?.status === "running" ? "running" : null);
      return getActiveJobRefetchInterval({
        realtimeConnected: sessionRealtime.status === "connected",
        screenActive,
        status,
      });
    },
  });

  useEffect(() => {
    if (!workspaceId) {
      return;
    }

    const routeRestore = resolveTerminalRouteRestore({
      jobs: jobsQuery.data?.jobs,
      openTerminalSessionIds,
      params: {
        jobId: params.jobId,
        projectId: params.projectId,
        terminalSessionId: params.terminalSessionId,
      },
      terminalSessions: terminalSessionsQuery.data?.terminalSessions,
    });

    if (routeRestore.projectId && routeRestore.projectId !== selectedProjectId) {
      setProjectId(workspaceId, routeRestore.projectId);
    }

    if (routeRestore.terminalJobId && routeRestore.terminalJobId !== selectedTerminalJobId) {
      setTerminalJobId(workspaceId, routeRestore.terminalJobId);
    }

    if (
      routeRestore.terminalSessionId &&
      routeRestore.terminalSessionId !== selectedTerminalSessionId
    ) {
      setTerminalSessionId(workspaceId, routeRestore.terminalSessionId);
    }

    const openIdsUnchanged =
      routeRestore.openTerminalSessionIds.length === openTerminalSessionIds.length &&
      routeRestore.openTerminalSessionIds.every((sessionId, index) => sessionId === openTerminalSessionIds[index]);
    if (!openIdsUnchanged) {
      setOpenTerminalSessionIds(
        workspaceId,
        routeRestore.openTerminalSessionIds,
      );
    }
  }, [
    jobsQuery.data?.jobs,
    openTerminalSessionIds,
    params.jobId,
    params.projectId,
    params.terminalSessionId,
    selectedProjectId,
    selectedTerminalJobId,
    selectedTerminalSessionId,
    setOpenTerminalSessionIds,
    setProjectId,
    setTerminalJobId,
    setTerminalSessionId,
    terminalSessionsQuery.data?.terminalSessions,
    workspaceId,
  ]);

  useEffect(() => {
    if (!workspaceId) {
      return;
    }

    const nextOpenIds = resolveOpenTerminalSessionIds(
      terminalSessionsQuery.data?.terminalSessions,
      openTerminalSessionIds,
      selectedTerminalSessionId,
    );
    const unchanged =
      nextOpenIds.length === openTerminalSessionIds.length &&
      nextOpenIds.every((sessionId, index) => sessionId === openTerminalSessionIds[index]);
    if (!unchanged) {
      setOpenTerminalSessionIds(workspaceId, nextOpenIds);
    }
  }, [
    openTerminalSessionIds,
    selectedTerminalSessionId,
    setOpenTerminalSessionIds,
    terminalSessionsQuery.data?.terminalSessions,
    workspaceId,
  ]);

  useEffect(() => {
    if (!workspaceId) {
      return;
    }

    const nextProjectId = resolveSelectedProjectId(overviewQuery.data?.projects, selectedProjectId);
    if (nextProjectId !== selectedProjectId) {
      setProjectId(workspaceId, nextProjectId);
    }
  }, [overviewQuery.data?.projects, selectedProjectId, setProjectId, workspaceId]);

  useEffect(() => {
    if (!workspaceId) {
      return;
    }

    const nextTerminalSessionId = resolveSelectedTerminalSessionId(
      terminalSessionsQuery.data?.terminalSessions,
      selectedTerminalSessionId,
    );
    if (nextTerminalSessionId !== selectedTerminalSessionId) {
      setTerminalSessionId(workspaceId, nextTerminalSessionId);
    }
  }, [
    selectedTerminalSessionId,
    setTerminalSessionId,
    terminalSessionsQuery.data?.terminalSessions,
    workspaceId,
  ]);

  useEffect(() => {
    if (!workspaceId || !selectedTerminalSession?.projectId) {
      return;
    }
    if (selectedTerminalSession.projectId !== selectedProjectId) {
      setProjectId(workspaceId, selectedTerminalSession.projectId);
    }
  }, [selectedProjectId, selectedTerminalSession?.projectId, setProjectId, workspaceId]);

  useEffect(() => {
    let cancelled = false;

    if (!workspaceId) {
      setCommand(defaultRunCommand);
      setComposerRestored(true);
      return () => {
        cancelled = true;
      };
    }

    setComposerRestored(false);
    void draftStore
      .readRunDraft(workspaceId, {
        projectId: selectedProjectId,
        terminalSessionId: selectedTerminalSessionId,
      })
      .then((storedDraft) => {
        if (cancelled) {
          return;
        }
        setCommand(storedDraft?.command?.trim() ? storedDraft.command : defaultRunCommand);
        setComposerMode(storedDraft?.inputMode === "intent" ? "intent" : "command");
        setIntentDraft(storedDraft?.intent ?? "");
        if (!selectedProjectId && storedDraft?.selectedProjectId) {
          setProjectId(workspaceId, storedDraft.selectedProjectId);
        }
        setComposerRestored(true);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedProjectId, selectedTerminalSessionId, setProjectId, workspaceId]);

  useEffect(() => {
    if (!workspaceId || !composerRestored) {
      return;
    }

    const timeout = setTimeout(() => {
      void draftStore.saveRunDraft(
        workspaceId,
        {
          command,
          inputMode: composerMode,
          intent: intentDraft,
          selectedProjectId,
        },
        {
          projectId: selectedProjectId,
          terminalSessionId: selectedTerminalSessionId,
        },
      );
    }, draftPersistDelayMs);

    return () => {
      clearTimeout(timeout);
    };
  }, [command, composerMode, composerRestored, intentDraft, selectedProjectId, selectedTerminalSessionId, workspaceId]);

  useEffect(() => {
    setSessionTitleDraft(selectedTerminalSession?.title ?? "");
  }, [selectedTerminalSession?.title]);

  const selectedProject =
    overviewQuery.data?.projects.find((project) => project.id === selectedProjectId) ??
    overviewQuery.data?.projects[0] ??
    null;
  const sessionProject =
    selectedTerminalSession?.projectId
      ? overviewQuery.data?.projects.find((project) => project.id === selectedTerminalSession.projectId) ?? null
      : selectedProject;
  const sessionProjectSummary = sessionProject ? getProjectSurfaceSummary(sessionProject) : null;
  const naturalLanguageProvider = useMemo(
    () => selectNaturalLanguageProvider(providerCatalogQuery.data?.providers),
    [providerCatalogQuery.data?.providers],
  );
  const naturalLanguageDisclosureTarget = useMemo<AiDisclosureTarget | null>(() => {
    if (!workspaceId || !naturalLanguageProvider) {
      return null;
    }

    return {
      credentialSource: naturalLanguageProvider.credentialSource,
      modelId: naturalLanguageProvider.modelId,
      modelLabel: naturalLanguageProvider.label,
      providerId: naturalLanguageProvider.providerId,
      providerLabel: getProviderDisplayName(naturalLanguageProvider.providerId),
      requestPath: naturalLanguageProvider.readiness.requestPath,
      threadLabel: selectedTerminalSession?.title ?? sessionProject?.name ?? "this CLI tab",
      workspaceId,
    };
  }, [naturalLanguageProvider, selectedTerminalSession?.title, sessionProject?.name, workspaceId]);
  const activeAiDisclosureTarget = pendingAiDisclosureRef.current ?? naturalLanguageDisclosureTarget;
  const commandHelperTitle = sessionProject ? `${sessionProject.name} CLI helper` : "CLI helper";
  const helperProjectId = sessionProject?.id ?? selectedProjectId ?? null;
  const existingCommandHelperSession = useMemo(
    () =>
      overviewQuery.data?.chatSessions.find(
        (chatSession) =>
          chatSession.title === commandHelperTitle &&
          chatSession.projectId === helperProjectId &&
          (!naturalLanguageProvider ||
            (chatSession.providerId === naturalLanguageProvider.providerId &&
              chatSession.modelId === naturalLanguageProvider.modelId)),
      ) ?? null,
    [commandHelperTitle, helperProjectId, naturalLanguageProvider, overviewQuery.data?.chatSessions],
  );
  const sessionJobs = terminalSessionDetailQuery.data?.jobs ?? [];
  const activeJob =
    terminalSessionDetailQuery.data?.currentJob ??
    (selectedTerminalSession?.currentJobId
      ? sessionJobs.find((job) => job.id === selectedTerminalSession.currentJobId) ?? null
      : null);
  const activeJobCancelRequested = isJobCancelRequested(activeJob);
  const sessionStatusTone = getSessionStatusTone(
    selectedTerminalSession,
    activeJob?.status ?? null,
    activeJobCancelRequested,
  );
  const sessionStatusLabel = getSessionStatusLabel(
    selectedTerminalSession,
    activeJob?.status ?? null,
    activeJobCancelRequested,
  );
  const activeJobAttemptSummary = getJobAttemptSummary(activeJob);
  const activeJobLivenessSummary = getJobLivenessSummary(activeJob);
  const activeJobRemoteSummary = getJobRemoteSummary(activeJob);
  const postSpawnInputSupported =
    Boolean(healthQuery.data?.execution.postSpawnInputSupported) &&
    supportsJobPostSpawnInput(activeJob) &&
    Boolean(activeJob && !isTerminalJobStatus(activeJob.status) && !activeJobCancelRequested);
  const activeJobMetaSummary =
    [activeJobAttemptSummary, activeJobLivenessSummary, activeJobRemoteSummary]
      .filter((value): value is string => Boolean(value))
      .join(" · ") || null;
  const workspaceActiveJobs = (jobsQuery.data?.jobs ?? []).filter((job) => !isTerminalJobStatus(job.status));
  const historyJobs = sessionJobs.filter((job) => isTerminalJobStatus(job.status));
  const mergedEvents = useMemo(() => {
    const events = [...(terminalSessionEventsQuery.data?.events ?? []), ...sessionRealtime.events];
    const unique = new Map<string, (typeof events)[number]>();

    for (const event of events) {
      unique.set(`${event.entityType}:${event.entityId}:${event.seq}`, event);
    }

    return [...unique.values()].sort((left, right) => left.seq - right.seq).slice(-80);
  }, [sessionRealtime.events, terminalSessionEventsQuery.data?.events]);
  const visibleEvents = showAllEvents ? mergedEvents : mergedEvents.slice(-18);
  const visibleHistory = showAllHistory ? historyJobs : historyJobs.slice(0, 8);
  const openTerminalSessions = useMemo(() => {
    const sessionsById = new Map(
      (terminalSessionsQuery.data?.terminalSessions ?? []).map((terminalSession) => [terminalSession.id, terminalSession]),
    );
    return openTerminalSessionIds
      .map((sessionId) => sessionsById.get(sessionId))
      .filter((terminalSession): terminalSession is ApiTerminalSession => Boolean(terminalSession));
  }, [openTerminalSessionIds, terminalSessionsQuery.data?.terminalSessions]);
  const visibleOpenTerminalSessions = openTerminalSessions.slice(0, 4);
  const hiddenOpenTerminalSessionCount = Math.max(0, openTerminalSessions.length - visibleOpenTerminalSessions.length);
  const cliSessionGroups = useMemo(
    () => buildCliSessionGroups(terminalSessionsQuery.data?.terminalSessions),
    [terminalSessionsQuery.data?.terminalSessions],
  );
  const resumableSessions = cliSessionGroups.idle.slice(0, 4);
  const selectedRunHeading = activeJob?.command?.trim()
    ? activeJob.command
    : selectedTerminalSession
      ? selectedTerminalSession.title
      : "Open a terminal tab";
  const selectedRunSummary = activeJob
    ? `${getJobStatusLabel(activeJob.status, activeJob)} · ${formatRelativeTime(activeJob.createdAt)}`
    : selectedTerminalSession
      ? `Tab ${sessionStatusLabel} · ${selectedTerminalSession.lastCommandAt ? `last command ${formatRelativeTime(selectedTerminalSession.lastCommandAt)}` : "no commands yet"}`
      : "Create a terminal tab to start direct command work.";
  const selectedRunNextAction = activeJob
    ? getJobNextAction(activeJob)
    : selectedTerminalSession
      ? "Run a direct command, or use natural language mode to draft one before you execute it."
      : "Create a tab first so commands, output, and recovery stay grouped together.";
  const recentCommandSuggestions = useMemo(
    () => buildRecentCommandSuggestions(historyJobs),
    [historyJobs],
  );
  const composerValue = composerMode === "intent" ? intentDraft : command;
  const composerDisabled =
    !workspaceId ||
    !composerRestored ||
    submitting ||
    suggestingCommand ||
    !composerValue.trim();
  const composerHelperText = getCliComposerHelperText(composerMode, naturalLanguageProvider);

  async function refreshTerminalState() {
    if (!workspaceId) {
      return;
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["overview", workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ["jobs", workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ["terminal-sessions", workspaceId] }),
      selectedTerminalSessionId
        ? queryClient.invalidateQueries({ queryKey: ["terminal-session", selectedTerminalSessionId] })
        : Promise.resolve(),
      selectedTerminalSessionId
        ? queryClient.invalidateQueries({ queryKey: ["terminal-session-events", selectedTerminalSessionId] })
        : Promise.resolve(),
    ]);
  }

  async function ensureCommandHelperSession() {
    if (commandHelperSessionId) {
      return commandHelperSessionId;
    }

    if (existingCommandHelperSession) {
      setCommandHelperSessionId(existingCommandHelperSession.id);
      return existingCommandHelperSession.id;
    }

    if (!workspaceId || !naturalLanguageProvider) {
      return null;
    }

    const created = await api.createChatSession(workspaceId, {
      conversationMode: "fast",
      modelId: naturalLanguageProvider.modelId,
      projectId: helperProjectId,
      providerId: naturalLanguageProvider.providerId,
      title: commandHelperTitle,
    });
    setCommandHelperSessionId(created.chatSession.id);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["overview", workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ["jobs", workspaceId] }),
    ]);
    return created.chatSession.id;
  }

  async function waitForSuggestionJob(jobId: string) {
    const timeoutAt = Date.now() + 25_000;

    while (Date.now() < timeoutAt) {
      const response = await api.fetchJob(jobId);
      if (!isCliSuggestionJobActive(response.job)) {
        return response.job;
      }

      await new Promise((resolve) => setTimeout(resolve, 1_200));
    }

    throw new Error("Command suggestion is still running. Try again in a moment.");
  }

  async function requestCommandSuggestion(options?: { skipDisclosure?: boolean }) {
    if (
      suggestingCommand ||
      !workspaceId ||
      !intentDraft.trim()
    ) {
      return;
    }

    if (!naturalLanguageProvider) {
      setActionError("Natural language mode needs a live AI provider. Switch to Command or configure one in More.");
      return;
    }

    if (
      !options?.skipDisclosure &&
      naturalLanguageDisclosureTarget &&
      isAiDisclosureRequired(naturalLanguageDisclosureTarget)
    ) {
      let disclosureAccepted = false;
      try {
        disclosureAccepted = await aiDisclosureStore.hasAcknowledged(
          naturalLanguageDisclosureTarget.workspaceId,
          naturalLanguageDisclosureTarget.providerId,
        );
      } catch (error) {
        setActionError(error instanceof Error ? error.message : "Provider disclosure status could not be confirmed.");
        return;
      }

      if (!disclosureAccepted) {
        pendingAiDisclosureRef.current = naturalLanguageDisclosureTarget;
        setShowAiDisclosure(true);
        return;
      }
    }

    setSuggestingCommand(true);
    setActionError(null);
    setSuggestionMessage("Preparing a command suggestion for review...");
    try {
      const suggestionIntent = await retryIntentStore.getOrCreate(
        `cli_intent:${workspaceId}:${selectedProjectId ?? "none"}:${naturalLanguageProvider?.providerId ?? "none"}`,
        JSON.stringify({
          intentDraft: intentDraft.trim(),
          projectId: selectedProjectId,
          providerId: naturalLanguageProvider?.providerId ?? null,
        }),
        "cli_intent",
      );
      const helperSessionId = await ensureCommandHelperSession();
      if (!helperSessionId) {
        throw new Error("A helper thread could not be prepared for this workspace.");
      }

      const response = await api.sendChatMessage(
        helperSessionId,
        buildCliCommandSuggestionPrompt(intentDraft.trim()),
        suggestionIntent.key,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["overview", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["jobs", workspaceId] }),
      ]);
      const settledJob = await waitForSuggestionJob(response.job.id);

      if (settledJob.status !== "succeeded") {
        throw new Error(settledJob.errorMessage ?? "Command suggestion could not be prepared.");
      }

      const helperThread = await api.fetchChatSession(helperSessionId);
      const settledJobPayload = settledJob.payload as Record<string, unknown> | null | undefined;
      const messageId = typeof settledJobPayload?.messageId === "string" ? settledJobPayload.messageId : null;
      const suggestionMessageText =
        (messageId
          ? helperThread.messages.find((message) => message.id === messageId)?.content
          : null) ??
        [...helperThread.messages].reverse().find((message) => message.role === "assistant")?.content ??
        "";
      const suggestion = parseCliCommandSuggestion(suggestionMessageText);

      if (!suggestion.command) {
        throw new Error(
          suggestion.rationale ??
            "Flaude could not turn that request into one safe command yet. Try being more specific.",
        );
      }

      setCommand(suggestion.command);
      setComposerMode("command");
      setIntentDraft("");
      setSuggestionMessage(
        suggestion.rationale ?? "Suggested command ready. Review it before you run it.",
      );
      await retryIntentStore.clear(
        `cli_intent:${workspaceId}:${selectedProjectId ?? "none"}:${naturalLanguageProvider?.providerId ?? "none"}`,
      );
    } catch (error) {
      setSuggestionMessage(null);
      setActionError(getActionErrorMessage(error, "Command suggestion could not be prepared."));
    } finally {
      setSuggestingCommand(false);
    }
  }

  async function acceptAiDisclosure() {
    const disclosure = pendingAiDisclosureRef.current;
    if (!disclosure) {
      setShowAiDisclosure(false);
      return;
    }

    try {
      await aiDisclosureStore.acknowledge(disclosure);
      pendingAiDisclosureRef.current = null;
      setShowAiDisclosure(false);
      await requestCommandSuggestion({ skipDisclosure: true });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not save provider disclosure.");
    }
  }

  async function createSession(options?: { projectId?: string | null; select?: boolean; title?: string | null }) {
    if (!workspaceId) {
      return null;
    }

    setCreatingSession(true);
    setActionError(null);
    try {
      const sessionIntent = await retryIntentStore.getOrCreate(
        `terminal_session:${workspaceId}:${options?.projectId ?? selectedProjectId ?? "none"}:${options?.title?.trim() ?? ""}`,
        JSON.stringify({
          projectId: options?.projectId ?? selectedProjectId ?? null,
          title: options?.title?.trim() ?? null,
        }),
        "terminal_session",
      );
      const response = await api.createTerminalSession(
        workspaceId,
        {
          projectId: options?.projectId ?? selectedProjectId,
          title: options?.title ?? null,
        },
        sessionIntent.key,
      );
      const nextSessionId = response.terminalSession.id;
      const nextOpenIds = [...new Set([...openTerminalSessionIds, nextSessionId])];
      setOpenTerminalSessionIds(workspaceId, nextOpenIds);
      if (options?.select !== false) {
        setTerminalSessionId(workspaceId, nextSessionId);
      }
      await refreshTerminalState();
      await trackActivationCheckpoint({
        checkpoint: "cli.first_started",
        detail: "Created a durable terminal tab from mobile.",
        surface: "CLI",
        workspaceId,
      });
      await retryIntentStore.clear(
        `terminal_session:${workspaceId}:${options?.projectId ?? selectedProjectId ?? "none"}:${options?.title?.trim() ?? ""}`,
      );
      return response.terminalSession;
    } catch (error) {
      setActionError(getActionErrorMessage(error, "Terminal tab could not be created."));
      return null;
    } finally {
      setCreatingSession(false);
    }
  }

  async function ensureSelectedSession() {
    if (selectedTerminalSession) {
      return selectedTerminalSession;
    }

    return createSession();
  }

  async function submitRun() {
    if (submitting || !workspaceId || !command.trim()) {
      return;
    }

    Keyboard.dismiss();
    setSubmitting(true);
    setActionError(null);
    setSuggestionMessage(null);
    try {
      const terminalSession = await ensureSelectedSession();
      if (!terminalSession) {
        return;
      }

      const commandIntent = await retryIntentStore.getOrCreate(
        `terminal_command:${workspaceId}:${terminalSession.id}`,
        JSON.stringify({
          command: command.trim(),
          projectId: terminalSession.projectId ?? selectedProjectId ?? null,
          terminalSessionId: terminalSession.id,
        }),
        "terminal_command",
      );
      const response = await api.sendTerminalCommand(
        terminalSession.id,
        {
          command: command.trim(),
          projectId: terminalSession.projectId ?? selectedProjectId,
        },
        commandIntent.key,
      );
      setTerminalJobId(workspaceId, response.job.id);
      setTerminalSessionId(workspaceId, response.terminalSession.id);
      const nextOpenIds = [...new Set([...openTerminalSessionIds, response.terminalSession.id])];
      setOpenTerminalSessionIds(workspaceId, nextOpenIds);
      await refreshTerminalState();
      await retryIntentStore.clear(`terminal_command:${workspaceId}:${terminalSession.id}`);
    } catch (error) {
      setActionError(getActionErrorMessage(error, "Command could not be submitted."));
    } finally {
      setSubmitting(false);
    }
  }

  function updateComposerMode(nextMode: CliComposerMode) {
    setComposerMode(nextMode);
    setActionError(null);
    if (nextMode === "intent") {
      setSuggestionMessage(null);
    }
  }

  async function cancelActiveJob() {
    if (!activeJob?.id || canceling || isTerminalJobStatus(activeJob.status)) {
      return;
    }

    setCanceling(true);
    setActionError(null);
    try {
      await api.cancelJob(activeJob.id);
      await refreshTerminalState();
    } catch (error) {
      setActionError(getActionErrorMessage(error, "Interrupt request failed."));
    } finally {
      setCanceling(false);
    }
  }

  async function sendActiveJobInput() {
    if (!activeJob?.id || !stdinDraft.trim() || sendingInput || !postSpawnInputSupported) {
      return;
    }

    Keyboard.dismiss();
    setSendingInput(true);
    setActionError(null);
    try {
      const inputScope = `terminal_input:${workspaceId ?? "none"}:${activeJob.id}`;
      const inputIntent = await retryIntentStore.getOrCreate(
        inputScope,
        JSON.stringify({
          appendNewline: true,
          input: stdinDraft.trim(),
          jobId: activeJob.id,
        }),
        "terminal_input",
      );
      await api.sendJobInput(
        activeJob.id,
        {
          appendNewline: true,
          input: stdinDraft.trim(),
        },
        inputIntent.key,
      );
      setStdinDraft("");
      await refreshTerminalState();
      await retryIntentStore.clear(inputScope);
    } catch (error) {
      setActionError(getActionErrorMessage(error, "Line input could not be sent to the active command."));
    } finally {
      setSendingInput(false);
    }
  }

  async function renameSelectedSession() {
    if (!selectedTerminalSessionId || !sessionTitleDraft.trim()) {
      return;
    }

    setSavingSession(true);
    setActionError(null);
    try {
      await api.updateTerminalSession(selectedTerminalSessionId, {
        title: sessionTitleDraft.trim(),
      });
      setShowRenameSession(false);
      await refreshTerminalState();
    } catch (error) {
      setActionError(getActionErrorMessage(error, "Terminal tab could not be renamed."));
    } finally {
      setSavingSession(false);
    }
  }

  async function retargetSelectedSession(projectId: string) {
    if (!workspaceId) {
      return;
    }

    setActionError(null);
    try {
      if (selectedTerminalSessionId) {
        await api.updateTerminalSession(selectedTerminalSessionId, { projectId });
      }
      setProjectId(workspaceId, projectId);
      setShowProjectSelector(false);
      await refreshTerminalState();
    } catch (error) {
      setActionError(getActionErrorMessage(error, "The terminal tab could not be retargeted."));
    }
  }

  function openSession(sessionId: string) {
    if (!workspaceId) {
      return;
    }
    const nextOpenIds = [...new Set([...openTerminalSessionIds, sessionId])];
    setOpenTerminalSessionIds(workspaceId, nextOpenIds);
    setTerminalSessionId(workspaceId, sessionId);
    setShowSidebar(false);
  }

  function closeSessionTab(sessionId: string) {
    if (!workspaceId) {
      return;
    }

    const nextOpenIds = openTerminalSessionIds.filter((candidateId) => candidateId !== sessionId);
    setOpenTerminalSessionIds(workspaceId, nextOpenIds);
    if (selectedTerminalSessionId === sessionId) {
      setTerminalSessionId(workspaceId, nextOpenIds[0] ?? null);
    }
  }

  async function archiveSelectedSession() {
    if (!workspaceId || !selectedTerminalSessionId) {
      return;
    }

    setSavingSession(true);
    setActionError(null);
    try {
      await api.archiveTerminalSession(selectedTerminalSessionId);
      closeSessionTab(selectedTerminalSessionId);
      setShowSidebar(false);
      await refreshTerminalState();
    } catch (error) {
      setActionError(getActionErrorMessage(error, "Terminal tab could not be archived."));
    } finally {
      setSavingSession(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: tokens.mode === "light" ? "#f4f4f5" : tokens.mode === "reader" ? "#F5F0E8" : "#000" }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6, flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Pressable onPress={() => setShowSidebar(true)} hitSlop={8} style={{ padding: 4 }}>
            <Feather name="menu" size={17} color={tokens.text} />
          </Pressable>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1, minWidth: 0 }}>
            <View style={{ width: 7, height: 7, borderRadius: 4, flexShrink: 0,
              backgroundColor: sessionRealtime.status === "offline" ? tokens.pillDangerBorder : activeJob && !isTerminalJobStatus(activeJob.status) ? tokens.pillWarningBorder : tokens.pillSuccessBorder,
            }} />
            <Text style={{ fontFamily: tokens.fontMonoStrong, fontSize: 13, color: tokens.text, fontWeight: "700", flexShrink: 1 }} numberOfLines={1}>
              {selectedTerminalSession?.title ?? "CLI"}
            </Text>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 0 }}>
            <Text style={{ color: tokens.textMuted, fontFamily: tokens.fontMono, fontSize: 11 }} numberOfLines={1}>
              {sessionProject ? sessionProject.name : "Workspace"} · {sessionStatusLabel}
            </Text>
            <Pressable onPress={() => setShowSidebar(true)} hitSlop={10} style={{ padding: 3 }}>
              <Feather name="layers" size={16} color={tokens.textMuted} />
            </Pressable>
          </View>
        </View>

        <View style={{ flex: 1, paddingHorizontal: 12, paddingBottom: 4 }}>
          {sessionProject ? (
            <View style={{ flexDirection: "row", alignItems: "center", paddingBottom: 6, flexShrink: 0 }}>
              <Pressable
                onPress={() => setShowProjectSelector(true)}
                style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: tokens.mode === "light" ? "rgba(0,0,0,0.04)" : "rgba(255,255,255,0.06)", borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: tokens.border }}
              >
                <Feather name="folder" size={11} color={tokens.textMuted} />
                <Text style={{ fontFamily: tokens.fontMono, fontSize: 11, color: tokens.textMuted }}>{sessionProject.name}</Text>
              </Pressable>
            </View>
          ) : null}
          {!workspaceId ? (
            <NoticeCard title="Workspace unavailable" tone="warning">
              Pick a workspace before opening terminal tabs, submitting commands, or replaying output.
            </NoticeCard>
          ) : null}
          {actionError ? (
            <Pressable onPress={() => setActionError(null)} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: tokens.pillWarningBg, borderRadius: 10, borderWidth: 1, borderColor: tokens.pillWarningBorder, marginBottom: 4 }}>
              <Feather name="alert-triangle" size={11} color={tokens.pillWarningText} />
              <Text style={{ fontFamily: tokens.fontMono, fontSize: 11, color: tokens.pillWarningText, flex: 1 }} numberOfLines={1}>{actionError}</Text>
            </Pressable>
          ) : null}
          {terminalSessionsQuery.error instanceof Error ? (
            <Pressable onPress={() => void refreshTerminalState()} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: tokens.pillDangerBg, borderRadius: 10, borderWidth: 1, borderColor: tokens.pillDangerBorder, marginBottom: 4 }}>
              <Feather name="alert-circle" size={11} color={tokens.pillDangerText} />
              <Text style={{ fontFamily: tokens.fontMono, fontSize: 11, color: tokens.pillDangerText, flex: 1 }} numberOfLines={1}>Sessions unavailable · tap to retry</Text>
            </Pressable>
          ) : null}
          {sessionRealtime.status === "reconnecting" || sessionRealtime.status === "offline" ? (
            <Pressable style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: tokens.pillWarningBg, borderRadius: 10, borderWidth: 1, borderColor: tokens.pillWarningBorder, marginBottom: 4 }}>
              <Feather name="wifi-off" size={11} color={tokens.pillWarningText} />
              <Text style={{ fontFamily: tokens.fontMono, fontSize: 11, color: tokens.pillWarningText, flex: 1 }} numberOfLines={1}>{getRealtimeStatusLabel(sessionRealtime.status)}</Text>
            </Pressable>
          ) : null}

          {/* Terminal output — fills remaining space */}
          <View style={{ flex: 1 }}>
            <TerminalPanel>
              {visibleEvents.map((event) => {
                const eventKey = `${event.entityType}:${event.entityId}:${event.seq}`;
                const lineText = `${formatRelativeTime(event.createdAt).split(" ")[0]} ${summarizeJobEvent(event)}`;
                const isCopied = copiedTerminalKey === eventKey;
                return (
                  <Pressable
                    key={eventKey}
                    onLongPress={() => {
                      Clipboard.setString(lineText);
                      setCopiedTerminalKey(eventKey);
                      setTimeout(() => setCopiedTerminalKey((prev) => (prev === eventKey ? null : prev)), 1600);
                    }}
                    delayLongPress={350}
                    style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                  >
                    <TerminalLine>{lineText}</TerminalLine>
                    <Feather
                      name={isCopied ? "check" : "copy"}
                      size={10}
                      color={isCopied ? tokens.pillSuccessText : tokens.terminalMuted ?? tokens.textMuted}
                      style={{ opacity: 0.45, flexShrink: 0 }}
                    />
                  </Pressable>
                );
              })}
              {!visibleEvents.length ? <TerminalLine muted>$ Waiting for terminal output...</TerminalLine> : null}
            </TerminalPanel>
          </View>
        </View>

        {/* Composer — always visible above tab bar */}
        <BottomDock>
          <View style={{ gap: 8 }}>
            {/* Mode toggle */}
            <View style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              backgroundColor: tokens.mode === "light" ? "rgba(255,255,255,0.7)" : tokens.mode === "reader" ? "rgba(235,225,205,0.80)" : "rgba(20,28,45,0.7)",
              borderColor: tokens.border,
              borderWidth: 1,
              borderRadius: 18,
              padding: 4,
            }}>
              {([
                ["command", "Command"],
                ["intent", "Natural language"],
              ] as const).map(([mode, label]) => {
                const selected = composerMode === mode;
                const disabled = mode === "intent" && providerCatalogQuery.isLoading;
                return (
                  <Pressable
                    key={mode}
                    disabled={disabled}
                    onPress={() => updateComposerMode(mode)}
                    style={{ flex: 1, borderRadius: 14, paddingVertical: 7, paddingHorizontal: 10, backgroundColor: selected ? tokens.text : "transparent", opacity: disabled ? 0.5 : 1 }}
                  >
                    <Text style={{ color: selected ? tokens.background : tokens.text, fontFamily: selected ? tokens.fontMonoStrong : tokens.fontMono, fontSize: 11, textAlign: "center" }}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Main composer input */}
            <View style={{
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: tokens.mode === "light" ? "rgba(255,255,255,0.9)" : tokens.mode === "reader" ? "rgba(250,244,232,0.92)" : "rgba(30,41,59,0.9)",
              borderColor: tokens.border,
              borderWidth: 1,
              borderRadius: 24,
              paddingHorizontal: 16,
              paddingVertical: 8,
              shadowColor: "#000",
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: tokens.mode === "light" ? 0.06 : 0.22,
              shadowRadius: 12,
              elevation: 4,
              minHeight: 48,
            }}>
              <Text style={{ fontFamily: tokens.fontMono, color: tokens.textMuted, marginRight: 8, fontSize: 13 }}>
                {getCliComposerPrefix(composerMode)}
              </Text>
              <Field
                autoCapitalize={composerMode === "intent" ? "sentences" : "none"}
                onChangeText={composerMode === "intent" ? setIntentDraft : setCommand}
                placeholder={getCliComposerPlaceholder(composerMode)}
                value={composerValue}
                style={{ flex: 1, backgroundColor: "transparent", borderWidth: 0, paddingHorizontal: 0, fontSize: 13, fontFamily: tokens.fontMono, paddingVertical: 0 }}
              />
              {activeJob && !isTerminalJobStatus(activeJob.status) && !activeJobCancelRequested ? (
                <Pressable disabled={canceling} onPress={() => void cancelActiveJob()} style={{ width: 30, height: 30, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(239,68,68,0.15)", borderRadius: 15, marginLeft: 8 }} hitSlop={8}>
                  <Feather name="square" size={13} color={tokens.pillDangerText} />
                </Pressable>
              ) : null}
              <Pressable
                disabled={composerDisabled}
                onPress={() => void (composerMode === "intent" ? requestCommandSuggestion() : submitRun())}
                style={{ width: 30, height: 30, alignItems: "center", justifyContent: "center", backgroundColor: composerDisabled ? "transparent" : tokens.text, borderRadius: 15, marginLeft: 8, borderWidth: composerDisabled ? 1 : 0, borderColor: tokens.border, opacity: composerDisabled ? 0.4 : 1 }}
                hitSlop={8}
              >
                <Feather name={suggestingCommand ? "cpu" : "arrow-up"} size={15} color={composerDisabled ? tokens.textMuted : tokens.background} />
              </Pressable>
            </View>

            {composerHelperText ? (
              <Text style={{ color: tokens.textMuted, fontFamily: tokens.fontMono, fontSize: 11, paddingHorizontal: 4 }}>{composerHelperText}</Text>
            ) : null}
            {suggestionMessage ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 4 }}>
                <Feather name="check-circle" size={11} color={tokens.pillSuccessText} />
                <Text style={{ fontFamily: tokens.fontMono, fontSize: 11, color: tokens.textMuted, flex: 1 }}>{suggestionMessage}</Text>
              </View>
            ) : null}

            {/* Stdin Input */}
            {postSpawnInputSupported ? (
              <View style={{
                flexDirection: "row",
                alignItems: "center",
                backgroundColor: tokens.mode === "light" ? "rgba(255,255,255,0.85)" : tokens.mode === "reader" ? "rgba(250,244,232,0.88)" : "rgba(30,41,59,0.85)",
                borderColor: tokens.border,
                borderWidth: 1,
                borderRadius: 24,
                paddingHorizontal: 16,
                paddingVertical: 8,
                shadowColor: "#000",
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.08,
                shadowRadius: 8,
                elevation: 2,
                minHeight: 44,
              }}>
                <Text style={{ fontFamily: tokens.fontMono, color: tokens.textMuted, marginRight: 8, fontSize: 13 }}>~</Text>
                <Field
                  autoCapitalize="none"
                  onChangeText={setStdinDraft}
                  placeholder="Send stdin input..."
                  style={{ flex: 1, backgroundColor: "transparent", borderWidth: 0, paddingHorizontal: 0, fontSize: 13, fontFamily: tokens.fontMono, paddingVertical: 0 }}
                  value={stdinDraft}
                />
                <Pressable
                  disabled={!stdinDraft.trim() || sendingInput}
                  onPress={() => void sendActiveJobInput()}
                  style={{ width: 30, height: 30, alignItems: "center", justifyContent: "center", backgroundColor: (!stdinDraft.trim() || sendingInput) ? "transparent" : tokens.text, borderRadius: 15, marginLeft: 8, borderWidth: (!stdinDraft.trim() || sendingInput) ? 1 : 0, borderColor: tokens.border, opacity: (!stdinDraft.trim() || sendingInput) ? 0.4 : 1 }}
                  hitSlop={8}
                >
                  <Feather name="corner-down-left" size={13} color={(!stdinDraft.trim() || sendingInput) ? tokens.textMuted : tokens.background} />
                </Pressable>
              </View>
            ) : null}
          </View>
        </BottomDock>
      </KeyboardAvoidingView>

      <BottomCardModal
        actions={
          <InlineRow>
            <ActionButton
              onPress={() => {
                pendingAiDisclosureRef.current = null;
                setShowAiDisclosure(false);
              }}
              size="compact"
              tone="secondary"
            >
              Cancel
            </ActionButton>
            <ActionButton onPress={() => void acceptAiDisclosure()} size="compact" tone="primary">
              I understand
            </ActionButton>
          </InlineRow>
        }
        detail={
          activeAiDisclosureTarget
            ? getAiDisclosureDetail(activeAiDisclosureTarget)
            : "This provider will receive the next natural-language request before Flaude can suggest a command."
        }
        onClose={() => {
          pendingAiDisclosureRef.current = null;
          setShowAiDisclosure(false);
        }}
        title={activeAiDisclosureTarget ? getAiDisclosureTitle(activeAiDisclosureTarget) : "Before sending"}
        visible={showAiDisclosure}
      >
        {activeAiDisclosureTarget ? (
          <Card compact variant="subtle">
            <InlineRow>
              {getAiDisclosurePills(activeAiDisclosureTarget).map((pill) => (
                <Pill key={pill} tone="primary">
                  {pill}
                </Pill>
              ))}
            </InlineRow>
            <Muted>
              This prompt appears once per workspace and provider before the first live command-suggestion request.
            </Muted>
          </Card>
        ) : null}
      </BottomCardModal>

      <SideBarModal
        onClose={() => setShowSidebar(false)}
        visible={showSidebar}
      >
        <View style={{ gap: 24, paddingHorizontal: 16, paddingTop: 8 }}>
          <Heading level={2}>Workspace</Heading>

          <View style={{ gap: 4 }}>
            <Text style={{ fontFamily: tokens.fontMonoStrong, fontSize: 13, color: tokens.text, letterSpacing: 0.5 }}>ACTIVE:   {cliSessionGroups.active.length}</Text>
            <Text style={{ fontFamily: tokens.fontMono, fontSize: 13, color: tokens.textMuted, letterSpacing: 0.5 }}>IDLE:     {cliSessionGroups.idle.length}</Text>
            <Text style={{ fontFamily: tokens.fontMono, fontSize: 13, color: tokens.textMuted, letterSpacing: 0.5 }}>ARCHIVED: {cliSessionGroups.archived.length}</Text>
          </View>

          <ActionButton
            onPress={() => void createSession()}
            tone="primary"
          >
            <Feather name="plus" size={16} color="#fff" /> New terminal
          </ActionButton>

          <View style={{ gap: 8 }}>
            {(terminalSessionsQuery.data?.terminalSessions ?? []).map((terminalSession) => {
              const project = overviewQuery.data?.projects.find((candidate) => candidate.id === terminalSession.projectId) ?? null;
              const selected = terminalSession.id === selectedTerminalSessionId;
              
              // Status light: green (completed/idle), yellow (running), red (failed) - note: API mostly returns running, idle, archived.
              const lightColor = 
                terminalSession.status === 'running' ? tokens.pillWarningText : 
                terminalSession.status === 'archived' ? tokens.textMuted : 
                tokens.pillSuccessText;

              return (
                <ListRow
                  key={terminalSession.id}
                  accessory={
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: lightColor }} />
                  }
                  detail={project ? project.name : "no project"}
                  onPress={() => {
                    openSession(terminalSession.id);
                    setShowSidebar(false);
                  }}
                  title={terminalSession.title}
                />
              );
            })}
            {!(terminalSessionsQuery.data?.terminalSessions?.length ?? 0) ? (
              <NoticeCard title="No terminals" tone="neutral">
                Create a session below
              </NoticeCard>
            ) : null}
          </View>
        </View>
      </SideBarModal>

      <BottomCardModal
        actions={
          <InlineRow>
            <ActionButton disabled={savingSession || !sessionTitleDraft.trim()} onPress={() => void renameSelectedSession()}>
              {savingSession ? "Saving..." : "Save name"}
            </ActionButton>
            <ActionButton onPress={() => setShowRenameSession(false)} tone="secondary">
              Cancel
            </ActionButton>
          </InlineRow>
        }
        detail="Short, explicit tab names make it easier to bounce among multiple terminal lanes from a phone."
        onClose={() => setShowRenameSession(false)}
        title="Rename terminal tab"
        visible={showRenameSession}
      >
        <Field autoCapitalize="words" onChangeText={setSessionTitleDraft} placeholder="Terminal tab name" value={sessionTitleDraft} />
      </BottomCardModal>

      <ContextSelectorModal
        detail="Project selection uses the same scope vocabulary as chat and projects. Retargeting here updates the current terminal tab when one is selected."
        emptyDetail="Seed a project first, then return here to scope direct terminal work."
        onClose={() => setShowProjectSelector(false)}
        onSelect={(projectId) => {
          void retargetSelectedSession(projectId);
        }}
        options={(overviewQuery.data?.projects ?? []).map((project) => ({
          detail: getProjectSurfaceSummary(project).detail,
          id: project.id,
          label: getProjectSurfaceSummary(project).typeLabel,
          labelTone: getProjectSurfaceSummary(project).typeTone,
          title: project.name,
        }))}
        selectedId={sessionProject?.id ?? selectedProjectId ?? null}
        title="Choose project"
        visible={showProjectSelector}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  tabRow: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 4,
  },
});
