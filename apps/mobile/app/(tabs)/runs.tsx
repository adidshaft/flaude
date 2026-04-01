import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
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
} from "../../src/components/primitives";
import { ContextSelectorModal, WorkContextCard } from "../../src/components/work-context";
import { api, createNonce, type ApiTerminalSession } from "../../src/lib/api";
import { buildCliSessionGroups } from "../../src/lib/cli-workbench";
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
  summarizeJobEvent,
} from "../../src/lib/jobs";
import { getProjectSurfaceSummary } from "../../src/lib/project-capabilities";
import { getActiveJobRefetchInterval, getJobsListRefetchInterval } from "../../src/lib/query-policy";
import { useRealtimeSubscription } from "../../src/lib/realtime";
import { useScreenActive } from "../../src/lib/use-screen-active";
import {
  resolveOpenTerminalSessionIds,
  resolveSelectedProjectId,
  resolveSelectedTerminalSessionId,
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
  const [showSessionManager, setShowSessionManager] = useState(false);
  const [showRenameSession, setShowRenameSession] = useState(false);
  const [sessionTitleDraft, setSessionTitleDraft] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const selectedProjectId = workContext.projectId;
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
    if (typeof params.terminalSessionId === "string" && params.terminalSessionId && workspaceId) {
      setTerminalSessionId(workspaceId, params.terminalSessionId);
      const nextOpenIds = resolveOpenTerminalSessionIds(
        terminalSessionsQuery.data?.terminalSessions,
        [...openTerminalSessionIds, params.terminalSessionId],
        params.terminalSessionId,
      );
      setOpenTerminalSessionIds(workspaceId, nextOpenIds.length ? nextOpenIds : [...openTerminalSessionIds, params.terminalSessionId]);
    }
  }, [
    openTerminalSessionIds,
    params.terminalSessionId,
    setOpenTerminalSessionIds,
    setTerminalSessionId,
    terminalSessionsQuery.data?.terminalSessions,
    workspaceId,
  ]);

  useEffect(() => {
    if (typeof params.projectId === "string" && params.projectId && workspaceId) {
      setProjectId(workspaceId, params.projectId);
    }
  }, [params.projectId, setProjectId, workspaceId]);

  useEffect(() => {
    if (!workspaceId || !params.jobId || !jobsQuery.data?.jobs.length) {
      return;
    }

    const matchingJob = jobsQuery.data.jobs.find((job) => job.id === params.jobId);
    if (!matchingJob) {
      return;
    }

    setTerminalJobId(workspaceId, matchingJob.id);
    if (matchingJob.terminalSessionId) {
      setTerminalSessionId(workspaceId, matchingJob.terminalSessionId);
      const nextOpenIds = resolveOpenTerminalSessionIds(
        terminalSessionsQuery.data?.terminalSessions,
        [...openTerminalSessionIds, matchingJob.terminalSessionId],
        matchingJob.terminalSessionId,
      );
      setOpenTerminalSessionIds(
        workspaceId,
        nextOpenIds.length ? nextOpenIds : [...openTerminalSessionIds, matchingJob.terminalSessionId],
      );
    }
  }, [
    jobsQuery.data?.jobs,
    openTerminalSessionIds,
    params.jobId,
    setOpenTerminalSessionIds,
    setTerminalJobId,
    setTerminalSessionId,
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
  const activeRemoteExecution =
    activeJob?.payload?.remoteExecution && typeof activeJob.payload.remoteExecution === "object"
      ? (activeJob.payload.remoteExecution as { adapterKind?: string; executorKind?: string })
      : null;
  const postSpawnInputSupported =
    Boolean(healthQuery.data?.execution.postSpawnInputSupported) &&
    activeRemoteExecution?.adapterKind === "managed_vendor" &&
    activeRemoteExecution?.executorKind === "local_process" &&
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
  const cliSessionGroups = useMemo(
    () => buildCliSessionGroups(terminalSessionsQuery.data?.terminalSessions),
    [terminalSessionsQuery.data?.terminalSessions],
  );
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
    setShowSessionManager(false);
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
      setShowSessionManager(false);
      await refreshTerminalState();
    } catch (error) {
      setActionError(getActionErrorMessage(error, "Terminal tab could not be archived."));
    } finally {
      setSavingSession(false);
    }
  }

  return (
    <SheetScaffold
      hero={
        <>
          <SectionTitle
            eyebrow="CLI"
            title="CLI workbench"
            detail="CLI is the input/output-first command surface: durable sessions, direct commands, and replayable output without pretending to be a full unrestricted PTY shell."
          />
          <WorkContextCard
            actions={
              <>
                <ActionButton onPress={() => setShowProjectSelector(true)} size="compact" tone="secondary">
                  Switch project
                </ActionButton>
                <ActionButton onPress={() => setShowRenameSession(true)} size="compact" tone="secondary">
                  Rename tab
                </ActionButton>
                <ActionButton onPress={() => setShowSessionManager(true)} size="compact" tone="secondary">
                  Tabs
                </ActionButton>
              </>
            }
            detail="Workspace, project, terminal tab, and live command state stay visible here so mobile command work does not drift into the wrong context."
            items={[
              {
                detail: workspaceId ?? "Switch workspaces from More before using terminal tabs.",
                label: "Workspace",
                statusLabel: overviewQuery.data?.workspace.status ?? "missing",
                statusTone: overviewQuery.data?.workspace.status === "active" ? "success" : "warning",
                value: overviewQuery.data?.workspace.name ?? "No workspace",
              },
              {
                detail: sessionProject
                  ? sessionProjectSummary?.detail ?? "Project selected"
                  : "Attach this tab to a project before you send project-local commands.",
                label: "Project",
                onPress: () => setShowProjectSelector(true),
                statusLabel: sessionProject ? "retarget" : "pick",
                statusTone: sessionProject ? "primary" : "warning",
                value: sessionProject?.name ?? "Select project",
              },
              {
                detail: selectedTerminalSession
                  ? `${selectedTerminalSession.lastCommandAt ? `last command ${formatRelativeTime(selectedTerminalSession.lastCommandAt)}` : "no commands yet"}`
                  : "Open or create a terminal tab first.",
                label: "CLI tab",
                onPress: () => setShowSessionManager(true),
                statusLabel: sessionStatusLabel,
                statusTone: sessionStatusTone,
                value: selectedTerminalSession?.title ?? "No tab",
              },
              {
                detail: activeJob ? `${buildJobSummary(activeJob)} · ${formatRelativeTime(activeJob.createdAt)}` : "No active command in this tab.",
                label: "Active command",
                statusLabel: activeJob ? getJobStatusLabel(activeJob.status, activeJob) : "idle",
                statusTone: activeJob ? getJobStatusTone(activeJob.status) : "neutral",
                value: activeJob?.command ?? "Quiet",
              },
            ]}
            title="Current context"
          />
          <Card variant="subtle">
            <InlineRow>
              <Pill tone={sessionStatusTone}>{sessionStatusLabel}</Pill>
              <Pill tone={getRealtimeStatusTone(sessionRealtime.status)}>{getRealtimeStatusLabel(sessionRealtime.status)}</Pill>
              <Pill tone={getExecutionPostureTone(healthQuery.data?.execution)}>
                {getExecutionPostureLabel(healthQuery.data?.execution)}
              </Pill>
            </InlineRow>
            <Heading level={2}>{selectedRunHeading}</Heading>
            <Muted>{selectedRunSummary}</Muted>
            {activeJobMetaSummary ? <Muted>{activeJobMetaSummary}</Muted> : null}
            <MetricGrid>
              <MetricCard
                detail={`${formatCompactNumber(historyJobs.length)} receipts in this tab`}
                label="Open tabs"
                tone={openTerminalSessions.length > 0 ? "primary" : "neutral"}
                value={formatCompactNumber(openTerminalSessions.length)}
              />
              <MetricCard
                detail={sessionProject ? `${sessionProject.name} · ${sessionProject.type}` : "This tab has no project target yet."}
                label="Target"
                tone="neutral"
                value={sessionProject?.name ?? "Unscoped"}
              />
              <MetricCard
                detail={getRealtimeStatusDescription(sessionRealtime.status)}
                label="Runtime"
                tone={getRealtimeStatusTone(sessionRealtime.status)}
                value={getExecutionRuntimeDescription(healthQuery.data ?? null)}
              />
            </MetricGrid>
            <InlineRow>
              <Pill tone="primary">persistent session</Pill>
              <Pill tone="neutral">one command per tab</Pill>
              <Pill tone={healthQuery.data?.execution.postSpawnInputSupported ? "primary" : "warning"}>
                {healthQuery.data?.execution.postSpawnInputSupported ? "line input on supported tabs" : "stdin unsupported"}
              </Pill>
              <Pill tone="warning">bounded replay</Pill>
            </InlineRow>
            <Muted>
              CLI tabs keep durable metadata and recent output, but this surface is still job-backed command
              execution rather than a full PTY shell. Post-spawn input is line-based and available only when the
              terminal is routed through the remote service with the local child executor.
            </Muted>
          </Card>
        </>
      }
    >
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

      <Card>
        <Heading level={3}>Start or resume</Heading>
        <Muted>Create a fresh CLI session, reopen an active one, or fall back to recent tabs without hunting through logs.</Muted>
        <InlineRow>
          <ActionButton disabled={creatingSession || !workspaceId} onPress={() => void createSession()}>
            {creatingSession ? "Opening..." : "New CLI"}
          </ActionButton>
          <ActionButton onPress={() => setShowSessionManager(true)} tone="secondary">
            Manage sessions
          </ActionButton>
        </InlineRow>
        <MetricGrid>
          <MetricCard
            detail={`${formatCompactNumber(cliSessionGroups.active.length)} active session${cliSessionGroups.active.length === 1 ? "" : "s"}`}
            label="Active"
            tone={cliSessionGroups.active.length > 0 ? "warning" : "neutral"}
            value={formatCompactNumber(cliSessionGroups.active.length)}
          />
          <MetricCard
            detail={`${formatCompactNumber(cliSessionGroups.idle.length)} ready to resume`}
            label="Idle"
            tone={cliSessionGroups.idle.length > 0 ? "primary" : "neutral"}
            value={formatCompactNumber(cliSessionGroups.idle.length)}
          />
          <MetricCard
            detail={`${formatCompactNumber(cliSessionGroups.archived.length)} archived for replay`}
            label="Archived"
            tone="neutral"
            value={formatCompactNumber(cliSessionGroups.archived.length)}
          />
        </MetricGrid>
      </Card>

      <Card>
        <Heading level={3}>Active tabs</Heading>
        <Muted>Keep a few CLI sessions open in parallel and make the current active tab obvious at a glance.</Muted>
        <ScrollView
          contentContainerStyle={styles.tabRow}
          horizontal
          showsHorizontalScrollIndicator={false}
        >
          {openTerminalSessions.map((terminalSession) => {
            const selected = terminalSession.id === selectedTerminalSessionId;
            const project = overviewQuery.data?.projects.find((candidate) => candidate.id === terminalSession.projectId) ?? null;
            return (
              <ActionButton
                key={terminalSession.id}
                onPress={() => openSession(terminalSession.id)}
                size="compact"
                tone={selected ? "primary" : "secondary"}
              >
                {selected ? `${terminalSession.title} · current` : `${terminalSession.title}${project ? ` · ${project.name}` : ""}`}
              </ActionButton>
            );
          })}
        </ScrollView>
        {!openTerminalSessions.length ? (
          <NoticeCard title="No open CLI tabs yet" tone="neutral">
            Create a session to keep its project target, command history, and output replay together.
          </NoticeCard>
        ) : null}
      </Card>

      <Card compact variant="subtle">
        <Heading level={3}>Recent and archived</Heading>
        <Muted>Idle and archived sessions still matter on mobile because they are often the fastest path back into ongoing work.</Muted>
        {cliSessionGroups.recent.slice(0, 4).map((terminalSession) => (
          <ListRow
            key={terminalSession.id}
            accessory={<Pill tone={terminalSession.status === "running" ? "warning" : "neutral"}>{terminalSession.status}</Pill>}
            detail={terminalSession.lastCommandAt ? `last command ${formatRelativeTime(terminalSession.lastCommandAt)}` : "No commands yet"}
            onPress={() => openSession(terminalSession.id)}
            title={terminalSession.title}
          />
        ))}
        {!cliSessionGroups.recent.length ? (
          <Muted>No recent CLI sessions yet.</Muted>
        ) : null}
      </Card>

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
                  selectedProviderModel: null,
                  text: activeJob
                    ? `Inspect the latest terminal session for "${buildJobSummary(activeJob)}" and tell me the next safe command.`
                    : "Inspect this project and tell me what terminal command to run next.",
                })
                .then(() => router.push("/(tabs)/chat"));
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

      <BottomCardModal
        actions={
          <InlineRow>
            <ActionButton disabled={creatingSession || !workspaceId} onPress={() => void createSession()} tone="secondary">
              {creatingSession ? "Opening..." : "New tab"}
            </ActionButton>
            <ActionButton onPress={() => setShowSessionManager(false)} tone="secondary">
              Done
            </ActionButton>
          </InlineRow>
        }
        detail="Closing a tab here only removes it from the current mobile tab strip. Archiving removes the durable terminal session itself after it is idle."
        onClose={() => setShowSessionManager(false)}
        title="Terminal tabs"
        visible={showSessionManager}
      >
        {selectedTerminalSession ? (
          <Card compact variant="subtle">
            <Heading level={3}>Current tab</Heading>
            <Muted>{selectedTerminalSession.title}</Muted>
            <InlineRow>
              <ActionButton onPress={() => setShowRenameSession(true)} size="compact" tone="secondary">
                Rename
              </ActionButton>
              <ActionButton
                disabled={!selectedTerminalSessionId || !openTerminalSessionIds.includes(selectedTerminalSessionId)}
                onPress={() => {
                  if (selectedTerminalSessionId) {
                    closeSessionTab(selectedTerminalSessionId);
                  }
                }}
                size="compact"
                tone="secondary"
              >
                Close tab
              </ActionButton>
              <ActionButton
                disabled={savingSession || selectedTerminalSession.status === "archived"}
                onPress={() => void archiveSelectedSession()}
                size="compact"
                tone="danger"
              >
                {savingSession ? "Archiving..." : "Archive"}
              </ActionButton>
            </InlineRow>
          </Card>
        ) : null}
        {(terminalSessionsQuery.data?.terminalSessions ?? []).map((terminalSession) => {
          const project = overviewQuery.data?.projects.find((candidate) => candidate.id === terminalSession.projectId) ?? null;
          const open = openTerminalSessionIds.includes(terminalSession.id);
          const selected = terminalSession.id === selectedTerminalSessionId;
          return (
            <ListRow
              key={terminalSession.id}
              accessory={
                <InlineRow>
                  <Pill tone={selected ? "primary" : terminalSession.status === "running" ? "warning" : "neutral"}>
                    {selected ? "current" : terminalSession.status}
                  </Pill>
                  {open ? <Pill tone="success">open</Pill> : <Pill tone="neutral">recent</Pill>}
                </InlineRow>
              }
              detail={[
                terminalSession.lastCommandAt ? `last command ${formatRelativeTime(terminalSession.lastCommandAt)}` : "no commands yet",
                project ? project.name : "no project",
              ].join(" · ")}
              onPress={() => openSession(terminalSession.id)}
              title={terminalSession.title}
            />
          );
        })}
        {!(terminalSessionsQuery.data?.terminalSessions?.length ?? 0) ? (
          <NoticeCard title="No terminal sessions yet" tone="neutral">
            Create the first tab to keep direct commands and output grouped together.
          </NoticeCard>
        ) : null}
      </BottomCardModal>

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
    </SheetScaffold>
  );
}

const styles = StyleSheet.create({
  tabRow: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 4,
  },
});
