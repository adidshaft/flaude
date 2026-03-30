import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Text } from "react-native";
import {
  ActionButton,
  Card,
  Divider,
  Field,
  InlineRow,
  MetricCard,
  MetricGrid,
  Muted,
  Pill,
  ProgressBar,
  Screen,
  SectionTitle,
} from "../../src/components/primitives";
import { api, createNonce } from "../../src/lib/api";
import { formatCompactNumber, formatRelativeTime, getJobStatusTone, summarizeJobs } from "../../src/lib/dashboard";
import { useRealtimeSubscription } from "../../src/lib/realtime";
import { useSessionStore } from "../../src/state/session";

const runPresets = ["pwd", "ls", "git status", "pnpm test"] as const;

export default function RunsScreen() {
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ jobId?: string }>();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const fetchOverview = () => {
    if (!workspaceId) {
      throw new Error("Workspace is unavailable.");
    }
    return api.fetchOverview(workspaceId);
  };
  const overview = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: fetchOverview,
    queryKey: ["overview", workspaceId],
  });
  const jobSummary = useMemo(() => summarizeJobs(overview.data?.jobs ?? []), [overview.data?.jobs]);
  const [command, setCommand] = useState("ls");
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const realtime = useRealtimeSubscription("job", activeJobId);

  useEffect(() => {
    if (typeof params.jobId === "string" && params.jobId) {
      setActiveJobId(params.jobId);
      return;
    }

    const latestJob = jobSummary.latestJob;
    if (!activeJobId && latestJob) {
      setActiveJobId(latestJob.id);
    }
  }, [activeJobId, jobSummary.latestJob, params.jobId]);

  useEffect(() => {
    if (!selectedProjectId) {
      setSelectedProjectId(overview.data?.projects[0]?.id ?? null);
    }
  }, [overview.data?.projects, selectedProjectId]);

  const selectedProject = overview.data?.projects.find((project) => project.id === selectedProjectId) ?? overview.data?.projects[0];
  const activeJob = jobSummary.sorted.find((job) => job.id === activeJobId) ?? jobSummary.latestJob;
  const activeRunProgress = activeJob?.status.toLowerCase().includes("running") ? 0.66 : activeJob ? 0.33 : 0;

  async function submitRun() {
    if (submitting || !workspaceId || !selectedProject?.id) {
      return;
    }

    setSubmitting(true);
    try {
      const response = await api.runCommand(workspaceId, selectedProject.id, command, createNonce("run"));
      setActiveJobId(response.job.id);
      setCommand("pwd");
      void queryClient.invalidateQueries({ queryKey: ["overview", workspaceId] });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen>
      <SectionTitle
        eyebrow="Runs"
        title="Cloud-side commands"
        detail="Commands stay off-device, pass policy checks, and stream back with resumable logs."
      />

      <Card>
        <InlineRow>
          <Pill tone="primary">{jobSummary.activeCount} active</Pill>
          <Pill tone={activeJob ? getJobStatusTone(activeJob.status) : "neutral"}>{activeJob?.status ?? "no run selected"}</Pill>
          <Pill tone={realtime.status === "connected" ? "success" : "warning"}>{realtime.status}</Pill>
        </InlineRow>
        <MetricGrid>
          <MetricCard
            detail={`${formatCompactNumber(jobSummary.failedCount)} failed`}
            label="Recent jobs"
            tone={jobSummary.failedCount > 0 ? "warning" : "success"}
            value={formatCompactNumber(jobSummary.sorted.length)}
          />
          <MetricCard
            detail={selectedProject ? `${selectedProject.type}` : "No project selected"}
            label="Target project"
            tone="neutral"
            value={selectedProject?.name ?? "Select one"}
          />
        </MetricGrid>
        <ProgressBar
          detail={activeJob ? `${activeJob.type} · ${formatRelativeTime(activeJob.createdAt)}` : "Choose a job to inspect"}
          label="Selected job"
          tone={activeJob ? getJobStatusTone(activeJob.status) : "neutral"}
          value={activeRunProgress}
        />
        <Muted>
          Safe presets only. Use the workspace project selector before sending a run so the command lands in the right repo.
        </Muted>
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Project target</Text>
        <Muted>Runs attach to a project so logs, artifacts, and previews remain organized.</Muted>
        <Divider />
        <InlineRow>
          {overview.data?.projects.map((project) => (
            <ActionButton
              key={project.id}
              onPress={() => setSelectedProjectId(project.id)}
              tone={selectedProjectId === project.id ? "primary" : "secondary"}
            >
              {project.name}
            </ActionButton>
          ))}
        </InlineRow>
        {!overview.data?.projects.length ? <Muted>No project selected yet.</Muted> : null}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Command composer</Text>
        <Muted>Keep commands short and intentional. Destructive or expensive work should stay out of this surface.</Muted>
        <Divider />
        <Field autoCapitalize="none" onChangeText={setCommand} value={command} />
        <InlineRow>
          {runPresets.map((preset) => (
            <ActionButton key={preset} onPress={() => setCommand(preset)} tone="secondary">
              {preset}
            </ActionButton>
          ))}
        </InlineRow>
        <ActionButton disabled={submitting || !selectedProject?.id} onPress={() => void submitRun()}>
          {submitting ? "Submitting..." : selectedProject?.id ? `Run on ${selectedProject.name}` : "Select a project"}
        </ActionButton>
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Live log tail</Text>
        <Muted>Latest events stream in here without forcing the app to stay foregrounded.</Muted>
        <Divider />
        <InlineRow>
          <Pill tone={realtime.status === "connected" ? "success" : "warning"}>{realtime.status}</Pill>
          <Pill tone={realtime.latest ? "primary" : "neutral"}>{realtime.latest?.eventType ?? "waiting for updates"}</Pill>
        </InlineRow>
        {realtime.events
          .filter((event) => event.eventType === "run.log")
          .map((event) => (
            <Muted key={`${event.entityId}:${event.seq}`}>{String(event.payload.line ?? "")}</Muted>
          ))}
        {!realtime.events.length ? <Muted>No active run logs yet.</Muted> : null}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Recent jobs</Text>
        <Muted>Tap any job to watch its log stream and keep context on the right session.</Muted>
        <Divider />
        {jobSummary.sorted.slice(0, 6).map((job) => (
          <Card key={job.id}>
            <InlineRow>
              <Pill tone={getJobStatusTone(job.status)}>{job.status}</Pill>
              <Pill tone={job.type === "deploy" ? "success" : job.type === "build" ? "warning" : "neutral"}>{job.type}</Pill>
            </InlineRow>
            <Text style={{ color: "#1f1a17", fontSize: 16, fontWeight: "700" }}>{job.command ?? "No command attached"}</Text>
            <Muted>{job.id}</Muted>
            <Muted>{formatRelativeTime(job.createdAt)}</Muted>
            <ActionButton onPress={() => setActiveJobId(job.id)} tone={activeJobId === job.id ? "primary" : "secondary"}>
              {activeJobId === job.id ? "Watching" : "Watch log"}
            </ActionButton>
          </Card>
        ))}
        {!jobSummary.sorted.length ? <Muted>No queued or recent jobs.</Muted> : null}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Execution posture</Text>
        <Muted>Commands run remotely, are rate-limited, and should stay within the workspace budget.</Muted>
        <Muted>Reconnects preserve the selected job and resume live log streams after app backgrounding.</Muted>
      </Card>
    </Screen>
  );
}
