import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, type Href, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import {
  ActionButton,
  BottomCardModal,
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
import { api, createNonce, type ApiTerminalSession } from "../../src/lib/api";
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
import { getActiveJobRefetchInterval, getJobsListRefetchInterval } from "../../src/lib/query-policy";
import { useRealtimeSubscription } from "../../src/lib/realtime";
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
  const [composerRestored, setComposerRestored] = useState(false);
  const [submitting, setSubmitting] = useState(false);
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
  const [sessionTitleDraft, setSessionTitleDraft] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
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
  const healthQuery = useQuery({
    enabled: screenActive,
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
  }, [command, composerRestored, selectedProjectId, selectedTerminalSessionId, workspaceId]);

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
      ? "Send a short command, reopen a recent tab, or jump to chat when you want natural-language help."
      : "Create a tab first so commands, output, and recovery stay grouped together.";
  const recentCommandSuggestions = useMemo(
    () => buildRecentCommandSuggestions(historyJobs),
    [historyJobs],
  );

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

  async function createSession(options?: { projectId?: string | null; select?: boolean; title?: string | null }) {
    if (!workspaceId) {
      return null;
    }

    setCreatingSession(true);
    setActionError(null);
    try {
      const response = await api.createTerminalSession(
        workspaceId,
        {
          projectId: options?.projectId ?? selectedProjectId,
          title: options?.title ?? null,
        },
        createNonce("terminal_session"),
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

    setSubmitting(true);
    setActionError(null);
    try {
      const terminalSession = await ensureSelectedSession();
      if (!terminalSession) {
        return;
      }

      const response = await api.sendTerminalCommand(
        terminalSession.id,
        {
          command: command.trim(),
          projectId: terminalSession.projectId ?? selectedProjectId,
        },
        createNonce("terminal_command"),
      );
      setTerminalJobId(workspaceId, response.job.id);
      setTerminalSessionId(workspaceId, response.terminalSession.id);
      const nextOpenIds = [...new Set([...openTerminalSessionIds, response.terminalSession.id])];
      setOpenTerminalSessionIds(workspaceId, nextOpenIds);
      await refreshTerminalState();
    } catch (error) {
      setActionError(getActionErrorMessage(error, "Command could not be submitted."));
    } finally {
      setSubmitting(false);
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

    setSendingInput(true);
    setActionError(null);
    try {
      await api.sendJobInput(
        activeJob.id,
        {
          appendNewline: true,
          input: stdinDraft.trim(),
        },
        createNonce("terminal_input"),
      );
      setStdinDraft("");
      await refreshTerminalState();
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
    <SafeAreaView style={{ flex: 1, backgroundColor: tokens.background }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, flexDirection: "row", alignItems: "center" }}>
          <ActionButton onPress={() => setShowSidebar(true)} tone="secondary" size="compact">
            <Feather name="menu" size={18} color={tokens.text} />
          </ActionButton>
          <View style={{ marginLeft: 12, flex: 1 }}>
            <Text style={{ fontFamily: tokens.fontStrong, fontSize: 16, color: tokens.text, fontWeight: "700" }} numberOfLines={1}>
              {selectedTerminalSession?.title ?? "CLI"}
            </Text>
            <Text style={{ color: tokens.textMuted, fontFamily: tokens.fontProse, fontSize: 12, lineHeight: 16 }} numberOfLines={1}>
              {sessionProject ? sessionProject.name : "Workspace"} · {selectedTerminalSession ? sessionStatusLabel : "start or resume"}
            </Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={{ gap: 16, padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      {!workspaceId ? (
        <NoticeCard title="Workspace unavailable" tone="warning">
          Pick a workspace before opening terminal tabs, submitting commands, or replaying output.
        </NoticeCard>
      ) : null}
      {actionError ? (
        <NoticeCard
          action={
            <ActionButton onPress={() => setActionError(null)} size="compact" tone="secondary">
              Dismiss
            </ActionButton>
          }
          title="CLI action needs attention"
          tone="warning"
        >
          {actionError}
        </NoticeCard>
      ) : null}
          {terminalSessionsQuery.error instanceof Error ? (
        <NoticeCard
          action={
            <ActionButton onPress={() => void refreshTerminalState()} size="compact" tone="secondary">
              Retry
            </ActionButton>
          }
          title="CLI sessions unavailable"
          tone="danger"
        >
          {terminalSessionsQuery.error.message}
        </NoticeCard>
      ) : null}

      <Card compact variant="subtle">
        <InlineRow>
          <Heading level={3}>Session strip</Heading>
          <Pill tone={cliSessionGroups.active.length > 0 ? "warning" : "neutral"}>
            {cliSessionGroups.active.length} active
          </Pill>
          <Pill tone={cliSessionGroups.idle.length > 0 ? "primary" : "neutral"}>
            {cliSessionGroups.idle.length} resumable
          </Pill>
          <Pill tone="neutral">{cliSessionGroups.archived.length} archived</Pill>
        </InlineRow>
        <Muted>
          CLI is a constrained command workbench. Durable tabs survive app suspension, but full PTY control still stays out of scope.
        </Muted>
        <InlineRow>
          <ActionButton disabled={creatingSession} onPress={() => void createSession()} size="compact">
            {creatingSession ? "Creating..." : "New tab"}
          </ActionButton>
          <ActionButton onPress={() => setShowSidebar(true)} size="compact" tone="secondary">
            All tabs
          </ActionButton>
          {selectedTerminalSession ? (
            <ActionButton onPress={() => setShowRenameSession(true)} size="compact" tone="secondary">
              Rename
            </ActionButton>
          ) : null}
          {selectedTerminalSession ? (
            <ActionButton disabled={savingSession} onPress={() => void archiveSelectedSession()} size="compact" tone="secondary">
              Archive
            </ActionButton>
          ) : null}
        </InlineRow>
        {openTerminalSessions.length ? (
          <InlineRow>
            {visibleOpenTerminalSessions.map((terminalSession) => (
              <ActionButton
                key={terminalSession.id}
                onPress={() => openSession(terminalSession.id)}
                size="compact"
                tone={terminalSession.id === selectedTerminalSessionId ? "primary" : "secondary"}
              >
                {terminalSession.title}
              </ActionButton>
            ))}
            {hiddenOpenTerminalSessionCount > 0 ? (
              <ActionButton onPress={() => setShowSidebar(true)} size="compact" tone="secondary">
                +{hiddenOpenTerminalSessionCount} more
              </ActionButton>
            ) : null}
          </InlineRow>
        ) : (
          <NoticeCard title="No open tabs yet" tone="neutral">
            Create a new tab or reopen a recent one to keep command work grouped and resumable.
          </NoticeCard>
        )}
      </Card>

      {!selectedTerminalSession ? (
        <Card>
          <Heading level={3}>Start or resume</Heading>
          <Muted>Use a new terminal tab for fresh work, or reopen a recent one when you want to keep command history and output together.</Muted>
          <InlineRow>
            {resumableSessions.map((terminalSession) => (
              <ActionButton
                key={terminalSession.id}
                onPress={() => openSession(terminalSession.id)}
                size="compact"
                tone="secondary"
              >
                {terminalSession.title}
              </ActionButton>
            ))}
          </InlineRow>
          {!resumableSessions.length ? (
            <NoticeCard title="Nothing resumable yet" tone="neutral">
              The first command you run will create the durable history this screen can reopen later.
            </NoticeCard>
          ) : null}
        </Card>
      ) : null}


      <Card>
        <Heading level={3}>Command input</Heading>
        <Muted>{selectedRunNextAction}</Muted>
        {!composerRestored ? (
          <Muted>Restoring the last command draft for this terminal tab.</Muted>
        ) : null}
        <ListRow
          accessory={<Pill tone={sessionProject ? "primary" : "warning"}>{sessionProject ? "targeted" : "pick one"}</Pill>}
          detail={
            sessionProject
              ? sessionProjectSummary?.detail ?? "Project selected"
              : "Pick the project this tab should operate on."
          }
          onPress={() => setShowProjectSelector(true)}
          title={sessionProject ? `Targeting ${sessionProject.name}` : "Choose a target project"}
        />
        <Muted>
          Project targeting scopes commands and follow-up jumps, but Flaude still treats each command as a durable run instead of preserving a shell cwd between turns.
        </Muted>
        {recentCommandSuggestions.length ? (
          <>
            <Muted>Recent commands</Muted>
            <InlineRow>
              {recentCommandSuggestions.map((suggestion) => (
                <ActionButton key={suggestion} onPress={() => setCommand(suggestion)} size="compact" tone="secondary">
                  {suggestion}
                </ActionButton>
              ))}
            </InlineRow>
          </>
        ) : null}
        <Field autoCapitalize="none" onChangeText={setCommand} placeholder="Command to run in this terminal tab" value={command} />
        <InlineRow>
          {runPresets.map((preset) => (
            <ActionButton key={preset} onPress={() => setCommand(preset)} size="compact" tone="secondary">
              {preset}
            </ActionButton>
          ))}
        </InlineRow>
        <InlineRow>
          <ActionButton
            disabled={!workspaceId || !composerRestored || submitting || !command.trim()}
            onPress={() => void submitRun()}
          >
            {submitting ? "Submitting..." : selectedTerminalSession ? `Run in ${selectedTerminalSession.title}` : "Open tab and run"}
          </ActionButton>
          <ActionButton
            onPress={() => {
              if (!workspaceId) {
                return;
              }
              void draftStore
                .saveChatDraft(workspaceId, {
                  selectedConversationMode: "planning",
                  selectedProviderModel: null,
                  text: activeJob
                    ? `Inspect the latest terminal session for "${buildJobSummary(activeJob)}" and tell me the next safe command.`
                    : "Inspect this project and tell me what terminal command to run next.",
                })
                .then(() =>
                  router.push(
                    buildRestorableSurfaceHref(
                      "chat",
                      activeJob?.id ? { jobId: activeJob.id } : {},
                      { projectId: sessionProject?.id ?? selectedProjectId ?? null },
                    ) as Href,
                  ),
                );
            }}
            tone="secondary"
          >
            Ask in chat
          </ActionButton>
        </InlineRow>
      </Card>

      <Card>
        <InlineRow>
          <Heading level={3}>Live output</Heading>
          <Pill tone={sessionStatusTone}>{sessionStatusLabel}</Pill>
          <Pill tone={getRealtimeStatusTone(sessionRealtime.status)}>{getRealtimeStatusLabel(sessionRealtime.status)}</Pill>
        </InlineRow>
        <ProgressBar
          detail={
            sessionProject
              ? `${sessionProject.name} · ${sessionProject.type}`
              : "Unscoped tab: attach a project when you want project-local commands."
          }
          label="Session posture"
          tone={sessionStatusTone}
          value={getRunProgress(activeJob?.status ?? (selectedTerminalSession?.status === "running" ? "running" : null))}
        />
        {activeJobMetaSummary ? <Muted>{activeJobMetaSummary}</Muted> : null}
        <InlineRow>
          {activeJob && !isTerminalJobStatus(activeJob.status) && !activeJobCancelRequested ? (
            <ActionButton disabled={canceling} onPress={() => void cancelActiveJob()} size="compact" tone="danger">
              {canceling ? "Interrupting..." : "Interrupt"}
            </ActionButton>
          ) : null}
          <ActionButton onPress={() => void refreshTerminalState()} size="compact" tone="secondary">
            Refresh
          </ActionButton>
          {activeJobCancelRequested ? <Pill tone="warning">cancel requested</Pill> : null}
        </InlineRow>
        {sessionRealtime.status === "reconnecting" || sessionRealtime.status === "offline" ? (
          <NoticeCard title={getRealtimeStatusLabel(sessionRealtime.status)} tone={getRealtimeStatusTone(sessionRealtime.status)}>
            {getRealtimeStatusDescription(sessionRealtime.status)}
          </NoticeCard>
        ) : null}
        <TerminalPanel>
          {visibleEvents.map((event) => (
            <TerminalLine key={`${event.entityType}:${event.entityId}:${event.seq}`}>
              {formatRelativeTime(event.createdAt).split(" ")[0]} {summarizeJobEvent(event)}
            </TerminalLine>
          ))}
          {!visibleEvents.length ? <TerminalLine muted>$ Waiting for terminal output...</TerminalLine> : null}
        </TerminalPanel>
        {postSpawnInputSupported ? (
          <>
            <Muted>
              This tab supports line input only. Arrow-key control, cursor movement, and full PTY prompts remain
              unsupported.
            </Muted>
            <Field
              autoCapitalize="none"
              onChangeText={setStdinDraft}
              placeholder="Send a line of input to the active command"
              value={stdinDraft}
            />
            <InlineRow>
              <ActionButton
                disabled={!stdinDraft.trim() || sendingInput}
                onPress={() => void sendActiveJobInput()}
                size="compact"
              >
                {sendingInput ? "Sending..." : "Send line input"}
              </ActionButton>
              <ActionButton
                onPress={() => setStdinDraft("")}
                size="compact"
                tone="secondary"
              >
                Clear
              </ActionButton>
            </InlineRow>
          </>
        ) : null}
        {mergedEvents.length > 18 ? (
          <ActionButton onPress={() => setShowAllEvents((current) => !current)} size="compact" tone="secondary">
            {showAllEvents ? "Show recent tail" : `Show all ${mergedEvents.length} lines`}
          </ActionButton>
        ) : null}
      </Card>

      <Card>
        <InlineRow>
          <Heading level={3}>Command history</Heading>
          <Pill tone="neutral">{historyJobs.length} receipts</Pill>
          <Pill tone={workspaceActiveJobs.length > 0 ? "warning" : "success"}>
            {workspaceActiveJobs.length > 0 ? `${workspaceActiveJobs.length} active in workspace` : "workspace quiet"}
          </Pill>
        </InlineRow>
        {visibleHistory.map((job) => (
          <ListRow
            key={job.id}
            accessory={<Pill tone={getJobStatusTone(job.status)}>{getJobStatusLabel(job.status, job)}</Pill>}
            detail={[
              formatRelativeTime(job.createdAt),
              getJobAttemptSummary(job),
              getJobRemoteSummary(job),
            ]
              .filter((value): value is string => Boolean(value))
              .join(" · ")}
            onPress={() => {
              if (!workspaceId) {
                return;
              }
              setTerminalJobId(workspaceId, job.id);
            }}
            title={buildJobSummary(job)}
          />
        ))}
        {historyJobs.length > 8 ? (
          <ActionButton onPress={() => setShowAllHistory((current) => !current)} tone="secondary">
            {showAllHistory ? "Show fewer receipts" : `Show all ${historyJobs.length} receipts`}
          </ActionButton>
        ) : null}
        {!historyJobs.length ? (
          <NoticeCard title="No receipts yet" tone="neutral">
            Finished commands, builds, and deploys tied to this terminal tab will collect here after the first run.
          </NoticeCard>
        ) : null}
      </Card>

        </ScrollView>
      </KeyboardAvoidingView>

      <SideBarModal
        onClose={() => setShowSidebar(false)}
        visible={showSidebar}
      >
        <View style={{ gap: 24 }}>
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
            <Feather name="plus" size={16} color="#fff" /> Start New Terminal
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
