import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Text } from "react-native";
import { Card, Field, Pill, Screen, SectionTitle, ActionButton, Muted } from "../../src/components/primitives";
import { api, createNonce } from "../../src/lib/api";
import { useRealtimeSubscription } from "../../src/lib/realtime";
import { useSessionStore } from "../../src/state/session";

export default function RunsScreen() {
  const queryClient = useQueryClient();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const overview = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: () => api.fetchOverview(workspaceId!),
    queryKey: ["overview", workspaceId],
  });
  const [command, setCommand] = useState("ls");
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const realtime = useRealtimeSubscription("job", activeJobId);

  useEffect(() => {
    const latestJob = overview.data?.jobs.find((job) => job.type === "sandbox_command");
    if (!activeJobId && latestJob) {
      setActiveJobId(latestJob.id);
    }
  }, [activeJobId, overview.data?.jobs]);

  async function submitRun() {
    if (!workspaceId) {
      return;
    }
    const projectId = overview.data?.projects[0]?.id;
    if (!projectId) {
      return;
    }
    const response = await api.runCommand(workspaceId, projectId, command, createNonce("run"));
    setActiveJobId(response.job.id);
    setCommand("pwd");
    void queryClient.invalidateQueries({ queryKey: ["overview", workspaceId] });
  }

  return (
    <Screen>
      <SectionTitle
        eyebrow="Runs"
        title="Cloud-side commands"
        detail="Commands never execute on-device. They go through the API, job queue, policy checks, and the server-side runner."
      />

      <Card>
        <Field autoCapitalize="none" onChangeText={setCommand} value={command} />
        <ActionButton onPress={() => void submitRun()}>Run command</ActionButton>
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Live log tail</Text>
        <Pill>{realtime.status}</Pill>
        {realtime.events
          .filter((event) => event.eventType === "run.log")
          .map((event) => (
            <Muted key={`${event.entityId}:${event.seq}`}>{String(event.payload.line ?? "")}</Muted>
          ))}
        {!realtime.events.length ? <Muted>No active run logs yet.</Muted> : null}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Recent jobs</Text>
        {overview.data?.jobs.map((job) => (
          <Muted key={job.id}>
            {job.type} · {job.status} {job.command ? `· ${job.command}` : ""}
          </Muted>
        ))}
      </Card>
    </Screen>
  );
}
