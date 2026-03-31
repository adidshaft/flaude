import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActionButton,
  BottomCardModal,
  Card,
  Divider,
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
import { api, createNonce } from "../../src/lib/api";
import { formatCompactNumber, formatRelativeTime, getJobStatusTone } from "../../src/lib/dashboard";
import { draftStore } from "../../src/lib/drafts";
import {
  getExecutionPostureLabel,
  getExecutionPostureTone,
  getExecutionRuntimeDescription,
  getRealtimeStatusDescription,
  getRealtimeStatusLabel,
  getRealtimeStatusTone,
  getRunErrorLabel,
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
import { getActiveJobRefetchInterval, getJobsListRefetchInterval } from "../../src/lib/query-policy";
import { useRealtimeSubscription } from "../../src/lib/realtime";
import { useScreenActive } from "../../src/lib/use-screen-active";
import { useSessionStore } from "../../src/state/session";

const runPresets = ["pwd", "ls", "git status", "pnpm test"] as const;
const defaultRunCommand = "ls";
const draftPersistDelayMs = 350;

type RunsPanel = "cli" | "history" | "live";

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

export default function RunsScreen() {
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ jobId?: string }>();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const screenActive = useScreenActive("runs");
  const [activePanel, setActivePanel] = useState<RunsPanel | null>(null);
  const [command, setCommand] = useState(defaultRunCommand);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [composerRestored, setComposerRestored] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [showAllEvents, setShowAllEvents] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [showProjectChoices, setShowProjectChoices] = useState(false);
  const realtime = useRealtimeSubscription("job", activeJobId, {
    enabled: screenActive && Boolean(activeJobId),
  });

  const overviewQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => api.fetchOverview(workspaceId!),
    queryKey: ["overview", workspaceId],
    staleTime: 30_000,
  });
  const jobsQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => api.fetchJobs(workspaceId!, { limit: 25 }),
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
  const activeJobQuery = useQuery({
    enabled: screenActive && Boolean(activeJobId),
    queryFn: () => api.fetchJob(activeJobId!),
    queryKey: ["job", activeJobId],
    refetchInterval: (query) => {
      const status = (query.state.data as { job?: { status?: string } } | undefined)?.job?.status ?? null;
      return getActiveJobRefetchInterval({
        realtimeConnected: realtime.status === "connected",
        screenActive,
        status,
      });
    },
  });
  const jobEventsQuery = useQuery({
    enabled: screenActive && Boolean(activeJobId),
    queryFn: () => api.fetchJobEvents(activeJobId!),
    queryKey: ["job-events", activeJobId],
    refetchInterval: (query) => {
      const status = (query.state.data as { job?: { status?: string } } | undefined)?.job?.status ?? null;
      return getActiveJobRefetchInterval({
        realtimeConnected: realtime.status === "connected",
        screenActive,
        status,
      });
    },
  });

  useEffect(() => {
    if (typeof params.jobId === "string" && params.jobId) {
      setActiveJobId(params.jobId);
      setActivePanel("live");
    }
  }, [params.jobId]);

  useEffect(() => {
    if (!activeJobId) {
      setActiveJobId(jobsQuery.data?.jobs[0]?.id ?? null);
    }
  }, [activeJobId, jobsQuery.data?.jobs]);

  useEffect(() => {
    let cancelled = false;

    if (!workspaceId) {
      setCommand(defaultRunCommand);
      setSelectedProjectId(null);
      setComposerRestored(true);
      return () => {
        cancelled = true;
      };
    }

    setComposerRestored(false);
    void draftStore.readRunDraft(workspaceId).then((storedDraft) => {
      if (cancelled) {
        return;
      }
      setCommand(storedDraft?.command?.trim() ? storedDraft.command : defaultRunCommand);
      setSelectedProjectId(storedDraft?.selectedProjectId ?? null);
      setComposerRestored(true);
    });

    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  useEffect(() => {
    if (!selectedProjectId) {
      setSelectedProjectId(overviewQuery.data?.projects[0]?.id ?? null);
    }
  }, [overviewQuery.data?.projects, selectedProjectId]);

  useEffect(() => {
    if (!workspaceId || !composerRestored) {
      return;
    }

    const timeout = setTimeout(() => {
      void draftStore.saveRunDraft(workspaceId, {
        command,
        selectedProjectId,
      });
    }, draftPersistDelayMs);

    return () => {
      clearTimeout(timeout);
    };
  }, [command, composerRestored, selectedProjectId, workspaceId]);

  const selectedProject =
    overviewQuery.data?.projects.find((project) => project.id === selectedProjectId) ?? overviewQuery.data?.projects[0] ?? null;
  const activeJob =
    activeJobQuery.data?.job ??
    jobsQuery.data?.jobs.find((job) => job.id === activeJobId) ??
    jobsQuery.data?.jobs[0] ??
    null;
  const activeJobProject = activeJob?.projectId
    ? overviewQuery.data?.projects.find((project) => project.id === activeJob.projectId) ?? null
    : null;
  const targetProject = activeJobProject ?? selectedProject;
  const activeJobs = (jobsQuery.data?.jobs ?? []).filter((job) => !isTerminalJobStatus(job.status));
  const historyJobs = (jobsQuery.data?.jobs ?? []).filter((job) => isTerminalJobStatus(job.status));
  const activeJobCancelRequested = isJobCancelRequested(activeJob);
  const activeJobAttemptSummary = getJobAttemptSummary(activeJob);
  const activeJobLivenessSummary = getJobLivenessSummary(activeJob);
  const activeJobRemoteSummary = getJobRemoteSummary(activeJob);
  const activeJobHeartbeatSummary =
    activeJob?.lastHeartbeatAt && !isTerminalJobStatus(activeJob.status)
      ? `heartbeat ${formatRelativeTime(activeJob.lastHeartbeatAt)}`
      : null;
  const activeJobMetaSummary = [
    activeJobAttemptSummary,
    activeJobHeartbeatSummary,
    activeJobLivenessSummary,
    activeJobRemoteSummary,
  ]
    .filter((value): value is string => Boolean(value))
    .join(" · ");
  const health = healthQuery.data ?? null;
  const selectedJobErrorLabel = getRunErrorLabel(activeJob?.errorCode ?? null, activeJob?.status ?? "");
  const selectedRunTitle = activeJob?.command?.trim()
    ? activeJob.command
    : activeJob
      ? activeJob.type.replaceAll("_", " ")
      : "No run selected";
  const selectedRunSummary = activeJob
    ? `${getJobStatusLabel(activeJob.status, activeJob)} · created ${formatRelativeTime(activeJob.createdAt)}${activeJob.finishedAt ? ` · finished ${formatRelativeTime(activeJob.finishedAt)}` : ""}`
    : "Open CLI for a direct command, or jump back to chat for natural-language requests.";
  const selectedRunNextAction = selectedJobErrorLabel
    ? `${selectedJobErrorLabel}${activeJob?.errorMessage ? ` · ${activeJob.errorMessage}` : ""}`
    : activeJob?.errorMessage
      ? activeJob.errorMessage
      : getJobNextAction(activeJob);
  const selectedRunHeading = activeJob ? selectedRunTitle : "Ready for the next run";
  const selectedRunStateLabel = activeJob ? getJobStatusLabel(activeJob.status, activeJob) : "quiet";
  const selectedRunStateTone = activeJob ? (activeJobCancelRequested ? "warning" : getJobStatusTone(activeJob.status)) : "neutral";

  const mergedEvents = useMemo(() => {
    const events = [...(jobEventsQuery.data?.events ?? []), ...realtime.events];
    const unique = new Map<string, (typeof events)[number]>();

    for (const event of events) {
      unique.set(`${event.entityType}:${event.entityId}:${event.seq}`, event);
    }

    return [...unique.values()]
      .sort((left, right) => left.seq - right.seq)
      .slice(-40);
  }, [jobEventsQuery.data?.events, realtime.events]);

  const visibleEvents = showAllEvents ? mergedEvents : mergedEvents.slice(-4);
  const fullEventTail = showAllEvents ? mergedEvents : mergedEvents.slice(-18);
  const visibleHistory = showAllHistory ? historyJobs : historyJobs.slice(0, 8);
  const selectedRunTargetDetail = targetProject
    ? `${targetProject.name} · ${targetProject.type}${targetProject.previewUrl ? " · preview ready" : " · no preview yet"}`
    : "Choose a project before you run a command.";
  const launcherDetail = activeJob
    ? `${buildJobSummary(activeJob)} · ${getJobStatusLabel(activeJob.status, activeJob)}`
    : "Nothing is executing right now.";

  async function submitRun() {
    if (submitting || !workspaceId || !selectedProject?.id || !command.trim()) {
      return;
    }

    setSubmitting(true);
    try {
      const response = await api.runCommand(workspaceId, selectedProject.id, command.trim(), createNonce("run"));
      setActiveJobId(response.job.id);
      setActivePanel("live");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["jobs", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["overview", workspaceId] }),
      ]);
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelActiveJob() {
    if (!activeJob?.id || canceling || isTerminalJobStatus(activeJob.status)) {
      return;
    }

    setCanceling(true);
    try {
      await api.cancelJob(activeJob.id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["jobs", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["job", activeJob.id] }),
        queryClient.invalidateQueries({ queryKey: ["job-events", activeJob.id] }),
      ]);
    } finally {
      setCanceling(false);
    }
  }

  return (
    <SheetScaffold
      hero={
        <>
          <SectionTitle
            eyebrow="Runs"
            title={getRunScreenTitle(health)}
            detail="Chat stays the natural-language lane. Runs keeps the separate CLI, live execution, and history behind one quiet launcher."
          />
          <Card variant="subtle">
            <InlineRow>
              <Pill tone={selectedRunStateTone}>{selectedRunStateLabel}</Pill>
              <Pill tone={getRealtimeStatusTone(realtime.status)}>{getRealtimeStatusLabel(realtime.status)}</Pill>
              <Pill tone={getExecutionPostureTone(health?.execution)}>{getExecutionPostureLabel(health?.execution)}</Pill>
            </InlineRow>
            <Heading level={2}>{selectedRunHeading}</Heading>
            <Muted>{selectedRunSummary}</Muted>
            {activeJobMetaSummary ? <Muted>{activeJobMetaSummary}</Muted> : null}
            <MetricGrid>
              <MetricCard
                detail={`${formatCompactNumber(historyJobs.length)} finished`}
                label="Live now"
                tone={activeJobs.length > 0 ? "warning" : "success"}
                value={formatCompactNumber(activeJobs.length)}
              />
              <MetricCard
                detail={selectedRunTargetDetail}
                label="Target"
                tone="neutral"
                value={targetProject?.name ?? "Pick one"}
              />
              <MetricCard
                detail={getRealtimeStatusDescription(realtime.status)}
                label="Runtime"
                tone={getRealtimeStatusTone(realtime.status)}
                value={getExecutionRuntimeDescription(health)}
              />
            </MetricGrid>
          </Card>
        </>
      }
    >
      {!workspaceId ? (
        <NoticeCard title="Workspace unavailable" tone="warning">
          Pick a workspace before opening the separate CLI, live queue, or run history.
        </NoticeCard>
      ) : null}
      {jobsQuery.error instanceof Error ? (
        <NoticeCard
          action={
            <ActionButton onPress={() => void jobsQuery.refetch()} size="compact" tone="secondary">
              Retry runs
            </ActionButton>
          }
          title="Runs unavailable"
          tone="danger"
        >
          {jobsQuery.error.message}
        </NoticeCard>
      ) : null}

      <Card compact variant="subtle">
        <Heading>Open a lane</Heading>
        <Muted>Each lane opens as a bottom card so the tab stays clean, readable, and one-handed.</Muted>
      </Card>

      <ListRow
        accessory={<Pill tone="primary">CLI</Pill>}
        detail={selectedProject ? `Direct terminal for ${selectedProject.name}. Short commands only.` : "Direct terminal for short, explicit sandbox commands."}
        onPress={() => setActivePanel("cli")}
        title="Separate terminal"
      />
      <ListRow
        accessory={<Pill tone={activeJobs.length > 0 ? "warning" : "neutral"}>{activeJobs.length > 0 ? `${activeJobs.length} live` : "quiet"}</Pill>}
        detail={launcherDetail}
        onPress={() => setActivePanel("live")}
        title="Live execution"
      />
      <ListRow
        accessory={<Pill tone="neutral">{historyJobs.length} receipts</Pill>}
        detail={historyJobs.length ? "Finished runs, builds, and deploys stay here." : "History will fill after the first completed job."}
        onPress={() => setActivePanel("history")}
        title="History"
      />

      <Card compact variant="subtle">
        <InlineRow>
          <ActionButton onPress={() => router.push("/(tabs)/chat")} size="compact" tone="secondary">
            Open chat
          </ActionButton>
          <ActionButton
            onPress={() => {
              if (!workspaceId) {
                return;
              }
              void draftStore.saveChatDraft(workspaceId, {
                selectedProviderModel: null,
                text: activeJob
                  ? `Inspect the latest execution for "${buildJobSummary(activeJob)}" and tell me what to do next.`
                  : "Inspect the workspace and tell me what the next terminal step should be.",
              }).then(() => router.push("/(tabs)/chat"));
            }}
            size="compact"
            tone="secondary"
          >
            Ask in chat
          </ActionButton>
        </InlineRow>
      </Card>

      <BottomCardModal
        actions={
          <InlineRow>
            <ActionButton onPress={() => setActivePanel(null)} tone="secondary">
              Done
            </ActionButton>
            <ActionButton
              onPress={() => {
                setActivePanel(null);
                router.push("/(tabs)/chat");
              }}
              tone="secondary"
            >
              Open chat
            </ActionButton>
          </InlineRow>
        }
        detail="The separate CLI lane stays here for direct terminal work. Chat remains the natural-language-first surface."
        onClose={() => setActivePanel(null)}
        title="CLI"
        visible={activePanel === "cli"}
      >
        <Card compact variant="subtle">
          <Heading level={3}>Target project</Heading>
          <ListRow
            accessory={<Pill tone={showProjectChoices ? "warning" : "primary"}>{showProjectChoices ? "hide" : "change"}</Pill>}
            detail={
              selectedProject
                ? `${selectedProject.type} · ${selectedProject.previewUrl ? "preview ready" : "no preview yet"}`
                : "Choose a project before sending a command."
            }
            leading={selectedProject ? <Pill tone="neutral">{selectedProject.type}</Pill> : undefined}
            onPress={() => setShowProjectChoices((current) => !current)}
            title={selectedProject ? `Targeting ${selectedProject.name}` : "Choose a project"}
          />
          {showProjectChoices
            ? overviewQuery.data?.projects.map((project) => (
                <ListRow
                  key={project.id}
                  accessory={<Pill tone={selectedProjectId === project.id ? "primary" : "neutral"}>{selectedProjectId === project.id ? "selected" : project.type}</Pill>}
                  detail={project.previewUrl ? "preview ready" : "no preview yet"}
                  onPress={() => {
                    setSelectedProjectId(project.id);
                    setShowProjectChoices(false);
                  }}
                  title={project.name}
                />
              ))
            : null}
          {!overviewQuery.data?.projects.length ? (
            <NoticeCard title="No projects yet" tone="warning">
              Create or seed a project before sending commands from the mobile terminal.
            </NoticeCard>
          ) : null}
        </Card>

        <Card>
          <Heading level={3}>Direct terminal</Heading>
          <Muted>Use this lane when you want explicit shell control instead of asking through chat.</Muted>
          {!composerRestored ? <Muted>Restoring the last CLI draft for this workspace.</Muted> : null}
          <Field autoCapitalize="none" onChangeText={setCommand} placeholder="Command to run in the sandbox" value={command} />
          <InlineRow>
            {runPresets.map((preset) => (
              <ActionButton key={preset} onPress={() => setCommand(preset)} size="compact" tone="secondary">
                {preset}
              </ActionButton>
            ))}
          </InlineRow>
          <ActionButton disabled={!composerRestored || submitting || !selectedProject?.id || !command.trim()} onPress={() => void submitRun()}>
            {submitting ? "Submitting..." : selectedProject?.id ? `Run on ${selectedProject.name}` : "Select a project"}
          </ActionButton>
        </Card>
      </BottomCardModal>

      <BottomCardModal
        actions={
          <InlineRow>
            <ActionButton onPress={() => setActivePanel(null)} tone="secondary">
              Done
            </ActionButton>
            <ActionButton onPress={() => void queryClient.invalidateQueries({ queryKey: ["jobs", workspaceId] })} tone="secondary">
              Refresh
            </ActionButton>
          </InlineRow>
        }
        detail="Watch the current run, tail recent output, and act on what is still moving."
        onClose={() => setActivePanel(null)}
        title="Live execution"
        visible={activePanel === "live"}
      >
        <Card compact variant="subtle">
          <InlineRow>
            <Pill tone={selectedRunStateTone}>{selectedRunStateLabel}</Pill>
            <Pill tone={getRealtimeStatusTone(realtime.status)}>{getRealtimeStatusLabel(realtime.status)}</Pill>
          </InlineRow>
          <Heading level={3}>{selectedRunHeading}</Heading>
          <Muted>{selectedRunNextAction}</Muted>
          <ProgressBar
            detail={selectedRunTargetDetail}
            label="Current posture"
            tone={selectedRunStateTone}
            value={getRunProgress(activeJob?.status ?? null)}
          />
          {activeJobMetaSummary ? <Muted>{activeJobMetaSummary}</Muted> : null}
          <InlineRow>
            {activeJob && !isTerminalJobStatus(activeJob.status) && !activeJobCancelRequested ? (
              <ActionButton disabled={canceling} onPress={() => void cancelActiveJob()} tone="danger" size="compact">
                {canceling ? "Canceling..." : "Stop run"}
              </ActionButton>
            ) : null}
            {activeJobCancelRequested ? <Pill tone="warning">cancel requested</Pill> : null}
          </InlineRow>
        </Card>

        {realtime.status === "reconnecting" || realtime.status === "offline" ? (
          <NoticeCard title={getRealtimeStatusLabel(realtime.status)} tone={getRealtimeStatusTone(realtime.status)}>
            {getRealtimeStatusDescription(realtime.status)}
          </NoticeCard>
        ) : null}

        <Card>
          <Heading level={3}>Live tail</Heading>
          <TerminalPanel>
            {fullEventTail.map((event) => (
              <TerminalLine key={`${event.entityType}:${event.entityId}:${event.seq}`}>
                {formatRelativeTime(event.createdAt).split(" ")[0]} {summarizeJobEvent(event)}
              </TerminalLine>
            ))}
            {!fullEventTail.length ? <TerminalLine muted>$ Waiting for run output...</TerminalLine> : null}
          </TerminalPanel>
          {mergedEvents.length > 18 ? (
            <ActionButton size="compact" onPress={() => setShowAllEvents((current) => !current)} tone="secondary">
              {showAllEvents ? "Show recent tail" : `Show all ${mergedEvents.length} lines`}
            </ActionButton>
          ) : null}
        </Card>

        <Card>
          <Heading level={3}>Live queue</Heading>
          {activeJobs.map((job) => (
            <ListRow
              key={job.id}
              accessory={<Pill tone={isJobCancelRequested(job) ? "warning" : getJobStatusTone(job.status)}>{getJobStatusLabel(job.status, job)}</Pill>}
              detail={[formatRelativeTime(job.createdAt), getJobAttemptSummary(job), getJobLivenessSummary(job), getJobRemoteSummary(job)]
                .filter((value): value is string => Boolean(value))
                .join(" · ")}
              onPress={() => setActiveJobId(job.id)}
              title={activeJob?.id === job.id ? `${buildJobSummary(job)} · watching` : buildJobSummary(job)}
            />
          ))}
          {!activeJobs.length ? (
            <NoticeCard title="Live queue is clear" tone="success">
              Nothing is queued or running right now. Open CLI when you want to start the next command.
            </NoticeCard>
          ) : null}
        </Card>
      </BottomCardModal>

      <BottomCardModal
        actions={
          <InlineRow>
            <ActionButton onPress={() => setActivePanel(null)} tone="secondary">
              Done
            </ActionButton>
          </InlineRow>
        }
        detail="Finished runs, builds, and deploys stay here so the first screen stays focused on what still matters."
        onClose={() => setActivePanel(null)}
        title="History"
        visible={activePanel === "history"}
      >
        <Card compact variant="subtle">
          <InlineRow>
            <Pill tone="neutral">{historyJobs.length} finished</Pill>
            <Pill tone={activeJobs.length > 0 ? "warning" : "success"}>{activeJobs.length > 0 ? `${activeJobs.length} still live` : "queue clear"}</Pill>
          </InlineRow>
          <Muted>Tap any receipt to reopen it in the live lane.</Muted>
        </Card>

        <Card>
          {visibleHistory.map((job) => (
            <ListRow
              key={job.id}
              accessory={
                <InlineRow>
                  <Pill tone={getJobStatusTone(job.status)}>{getJobStatusLabel(job.status, job)}</Pill>
                  <Pill tone={job.type === "deploy" ? "success" : job.type === "build" ? "warning" : "neutral"}>
                    {job.type.replaceAll("_", " ")}
                  </Pill>
                </InlineRow>
              }
              detail={[formatRelativeTime(job.createdAt), getJobAttemptSummary(job), getJobRemoteSummary(job)]
                .filter((value): value is string => Boolean(value))
                .join(" · ")}
              onPress={() => {
                setActiveJobId(job.id);
                setActivePanel("live");
              }}
              title={buildJobSummary(job)}
            />
          ))}
          {historyJobs.length > 8 ? (
            <ActionButton onPress={() => setShowAllHistory((current) => !current)} tone="secondary">
              {showAllHistory ? "Show fewer finished runs" : `Show all ${historyJobs.length} finished runs`}
            </ActionButton>
          ) : null}
          {!historyJobs.length ? (
            <NoticeCard title="History is empty" tone="neutral">
              Finished runs, builds, and deploys will collect here after the first completed job.
            </NoticeCard>
          ) : null}
        </Card>
      </BottomCardModal>
    </SheetScaffold>
  );
}
