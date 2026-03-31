import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActionButton,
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
  Screen,
  SectionTitle,
  TerminalLine,
  TerminalPanel,
} from "../../src/components/primitives";
import { api, createNonce } from "../../src/lib/api";
import { formatCompactNumber, formatRelativeTime, getJobStatusTone } from "../../src/lib/dashboard";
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
import { draftStore } from "../../src/lib/drafts";
import {
  buildJobSummary,
  getJobNextAction,
  isTerminalJobStatus,
  getJobAttemptSummary,
  getJobLivenessSummary,
  getJobRemoteSummary,
  getJobStatusLabel,
  isJobCancelRequested,
  summarizeJobEvent,
} from "../../src/lib/jobs";
import {
  getActiveJobRefetchInterval,
  getJobsListRefetchInterval,
} from "../../src/lib/query-policy";
import { useRealtimeSubscription } from "../../src/lib/realtime";
import { useScreenActive } from "../../src/lib/use-screen-active";
import { useSessionStore } from "../../src/state/session";

const runPresets = ["pwd", "ls", "git status", "pnpm test"] as const;
const defaultRunCommand = "ls";
const draftPersistDelayMs = 350;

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
  const [command, setCommand] = useState(defaultRunCommand);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [composerRestored, setComposerRestored] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [showAllEvents, setShowAllEvents] = useState(false);
  const [showAllJobs, setShowAllJobs] = useState(false);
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
  const activeJobCancelRequested = isJobCancelRequested(activeJob);
  const activeJobAttemptSummary = getJobAttemptSummary(activeJob);
  const activeJobLivenessSummary = getJobLivenessSummary(activeJob);
  const activeJobRemoteSummary = getJobRemoteSummary(activeJob);
  const activeJobHeartbeatSummary =
    activeJob?.lastHeartbeatAt && !isTerminalJobStatus(activeJob.status)
      ? `heartbeat ${formatRelativeTime(activeJob.lastHeartbeatAt)}`
      : null;
  const activeJobMetaSummary = [activeJobAttemptSummary, activeJobHeartbeatSummary, activeJobLivenessSummary, activeJobRemoteSummary]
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
    : "Pick a recent run or submit a short, auditable command.";
  const selectedRunNextAction = selectedJobErrorLabel
    ? `${selectedJobErrorLabel}${activeJob?.errorMessage ? ` · ${activeJob.errorMessage}` : ""}`
    : activeJob?.errorMessage
      ? activeJob.errorMessage
      : getJobNextAction(activeJob);
  const selectedRunHeading = activeJob ? selectedRunTitle : "Ready for a new run";
  const selectedRunStateLabel = activeJob ? getJobStatusLabel(activeJob.status, activeJob) : "quiet";
  const selectedRunStateTone = activeJob ? (activeJobCancelRequested ? "warning" : getJobStatusTone(activeJob.status)) : "neutral";
  const selectedRunTargetDetail = targetProject
    ? `${targetProject.name} · ${targetProject.type}${targetProject.previewUrl ? " · preview ready" : ""}`
    : "Choose a project before you run a command.";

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
  const jobActivity = useMemo(() => {
    const jobs = jobsQuery.data?.jobs ?? [];
    const activeCount = jobs.filter((job) => !isTerminalJobStatus(job.status)).length;
    const finishedCount = jobs.length - activeCount;

    return {
      activeCount,
      finishedCount,
    };
  }, [jobsQuery.data?.jobs]);

  const visibleEvents = showAllEvents ? mergedEvents : mergedEvents.slice(-4);
  const visibleJobs = showAllJobs ? jobsQuery.data?.jobs ?? [] : (jobsQuery.data?.jobs ?? []).slice(0, 6);

  async function submitRun() {
    if (submitting || !workspaceId || !selectedProject?.id) {
      return;
    }

    setSubmitting(true);
    try {
      const response = await api.runCommand(workspaceId, selectedProject.id, command.trim(), createNonce("run"));
      setActiveJobId(response.job.id);
      void Promise.all([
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
    <Screen>
      <SectionTitle
        eyebrow="Runs"
        title={getRunScreenTitle(health)}
        detail="Current run first. Keep the live tail light, then open history only when you need the receipts."
      />

      {!workspaceId ? (
        <NoticeCard title="Workspace unavailable" tone="warning">
          Pick a workspace before submitting or reviewing runs.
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

      <Card variant="raised">
        <InlineRow>
          <Pill tone={selectedRunStateTone}>
            {selectedRunStateLabel}
          </Pill>
          <Pill tone={getRealtimeStatusTone(realtime.status)}>{getRealtimeStatusLabel(realtime.status)}</Pill>
          <Pill tone={getExecutionPostureTone(health?.execution)}>{getExecutionPostureLabel(health?.execution)}</Pill>
          <Pill tone="neutral">{formatCompactNumber(jobsQuery.data?.jobs.length ?? 0)} recent</Pill>
        </InlineRow>
        <Heading level={1}>{selectedRunHeading}</Heading>
        <Muted>{selectedRunSummary}</Muted>
        {activeJobMetaSummary ? <Muted>{activeJobMetaSummary}</Muted> : null}
        <MetricGrid>
          <MetricCard
            detail={`${formatCompactNumber(jobActivity.finishedCount)} finished`}
            label="Open now"
            tone={jobActivity.activeCount > 0 ? "warning" : "success"}
            value={formatCompactNumber(jobActivity.activeCount)}
          />
          <MetricCard
            detail={selectedRunTargetDetail}
            label="Target"
            tone="neutral"
            value={targetProject?.name ?? "Select one"}
          />
          <MetricCard
            detail={getRealtimeStatusDescription(realtime.status)}
            label="Runtime"
            tone={getRealtimeStatusTone(realtime.status)}
            value={getExecutionRuntimeDescription(health)}
          />
        </MetricGrid>
        <ProgressBar
          detail={
            selectedRunNextAction
          }
          label="Next safe move"
          tone={selectedRunStateTone}
          value={getRunProgress(activeJob?.status ?? null)}
        />
        <InlineRow>
          {activeJob && !isTerminalJobStatus(activeJob.status) && !activeJobCancelRequested ? (
            <ActionButton
              disabled={canceling}
              onPress={() => void cancelActiveJob()}
              tone="danger"
              size="compact"
            >
              {canceling ? "Canceling..." : "Stop run"}
            </ActionButton>
          ) : null}
          {activeJobCancelRequested ? (
            <Pill tone="warning">cancellation pending</Pill>
          ) : null}
          {activeJob && isTerminalJobStatus(activeJob.status) ? (
            <Pill tone={getJobStatusTone(activeJob.status)}>{getJobStatusLabel(activeJob.status, activeJob)}</Pill>
          ) : null}
          <ActionButton
            onPress={() =>
              activeJob?.id
                ? void Promise.all([
                    queryClient.invalidateQueries({ queryKey: ["job", activeJob.id] }),
                    queryClient.invalidateQueries({ queryKey: ["job-events", activeJob.id] }),
                    queryClient.invalidateQueries({ queryKey: ["jobs", workspaceId] }),
                  ])
                : undefined
            }
            tone="secondary"
            size="compact"
          >
            Refresh
          </ActionButton>
        </InlineRow>
      </Card>

      <Card>
        <Heading>Live tail</Heading>
        <Muted>
          Keep the terminal light by default. Expand only when you need the full recent tail.
        </Muted>
        <Divider />
        <InlineRow>
          <Pill tone={getRealtimeStatusTone(realtime.status)}>{getRealtimeStatusLabel(realtime.status)}</Pill>
          {mergedEvents.length ? <Pill tone="neutral">{mergedEvents.length} lines</Pill> : null}
          {canceling ? <Muted>Canceling...</Muted> : null}
        </InlineRow>
        {realtime.status === "reconnecting" || realtime.status === "offline" ? (
          <NoticeCard title={getRealtimeStatusLabel(realtime.status)} tone={getRealtimeStatusTone(realtime.status)}>
            {getRealtimeStatusDescription(realtime.status)}
          </NoticeCard>
        ) : null}
        <TerminalPanel>
          {visibleEvents.map((event) => (
            <TerminalLine key={`${event.entityType}:${event.entityId}:${event.seq}`}>
              {formatRelativeTime(event.createdAt).split(" ")[0]} {summarizeJobEvent(event)}
            </TerminalLine>
          ))}
          {!mergedEvents.length ? (
            <TerminalLine muted>$ Waiting for run output...</TerminalLine>
          ) : null}
        </TerminalPanel>
        {mergedEvents.length > 4 ? (
          <ActionButton size="compact" onPress={() => setShowAllEvents((current) => !current)} tone="secondary">
            {showAllEvents ? "Collapse log tail" : `Show all ${mergedEvents.length} lines`}
          </ActionButton>
        ) : null}
      </Card>

      <Card>
        <Heading>New run</Heading>
        <Muted>
          Keep commands short and auditable. Heavier or destructive work should move into builds, deploys, or a stronger isolated sandbox tier.
        </Muted>
        <Divider />
        <ListRow
          accessory={
            <Pill tone={showProjectChoices ? "warning" : "primary"}>
              {showProjectChoices ? "hide" : "change"}
            </Pill>
          }
          detail={
            selectedProject
              ? `${selectedProject.type} · ${selectedProject.previewUrl ? "preview ready" : "no preview yet"}`
              : "Choose a project before you run a command."
          }
          leading={selectedProject ? <Pill tone="neutral">{selectedProject.type}</Pill> : undefined}
          onPress={() => setShowProjectChoices((current) => !current)}
          title={selectedProject ? `Targeting ${selectedProject.name}` : "Choose a project"}
        />
        {showProjectChoices
          ? overviewQuery.data?.projects.map((project) => (
              <ListRow
                key={project.id}
                accessory={
                  <Pill tone={selectedProjectId === project.id ? "primary" : "neutral"}>
                    {selectedProjectId === project.id ? "selected" : project.type}
                  </Pill>
                }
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
            Create or seed a project before sending commands from mobile.
          </NoticeCard>
        ) : null}
        {!composerRestored ? <Muted>Restoring your last run command for this workspace.</Muted> : null}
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

      <Card>
        <Heading>History</Heading>
        <Muted>Durable run history stays here when you need to switch context, recover work, or explain a failure.</Muted>
        <Divider />
        {visibleJobs.map((job) => (
          <ListRow
            accessory={
              <InlineRow>
                <Pill tone={isJobCancelRequested(job) ? "warning" : getJobStatusTone(job.status)}>
                  {getJobStatusLabel(job.status, job)}
                </Pill>
                <Pill tone={job.type === "deploy" ? "success" : job.type === "build" ? "warning" : "neutral"}>
                  {job.type.replaceAll("_", " ")}
                </Pill>
              </InlineRow>
            }
            detail={[formatRelativeTime(job.createdAt), getJobAttemptSummary(job), getJobRemoteSummary(job)]
              .filter((value): value is string => Boolean(value))
              .join(" · ")}
            key={job.id}
            onPress={() => setActiveJobId(job.id)}
            title={activeJob?.id === job.id ? `${buildJobSummary(job)} · watching` : buildJobSummary(job)}
          />
        ))}
        {(jobsQuery.data?.jobs.length ?? 0) > 6 ? (
          <ActionButton onPress={() => setShowAllJobs((current) => !current)} tone="secondary">
            {showAllJobs ? "Show fewer jobs" : `Show all ${jobsQuery.data?.jobs.length ?? 0} jobs`}
          </ActionButton>
        ) : null}
        {!jobsQuery.data?.jobs.length ? (
          <NoticeCard title="No recent runs" tone="neutral">
            Durable run history will appear here after the first queued command, build, or deploy.
          </NoticeCard>
        ) : null}
      </Card>
    </Screen>
  );
}
