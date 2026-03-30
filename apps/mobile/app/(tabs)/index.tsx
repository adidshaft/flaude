import { Link } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Text } from "react-native";
import { Card, Pill, Screen, SectionTitle, ActionButton, Muted } from "../../src/components/primitives";
import { api } from "../../src/lib/api";
import { useSessionStore } from "../../src/state/session";

export default function HomeScreen() {
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const { data } = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: () => api.fetchOverview(workspaceId!),
    queryKey: ["overview", workspaceId],
  });

  return (
    <Screen>
      <SectionTitle
        eyebrow="Workspace"
        title={data?.workspace.name ?? "No workspace selected"}
        detail="Recent projects, live jobs, and spend posture from one mobile command center."
      />

      <Card>
        <Pill>{data?.workspace.status ?? "loading"}</Pill>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Projects</Text>
        {data?.projects.map((project) => (
          <Link href={`/project/${project.id}`} key={project.id} style={{ color: "#b0522f", fontSize: 16 }}>
            {project.name} · {project.type}
          </Link>
        ))}
        {!data?.projects.length ? <Muted>No projects yet.</Muted> : null}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Recent jobs</Text>
        {data?.jobs.slice(0, 4).map((job) => (
          <Muted key={job.id}>
            {job.type} · {job.status} {job.command ? `· ${job.command}` : ""}
          </Muted>
        ))}
        {!data?.jobs.length ? <Muted>No queued or recent jobs.</Muted> : null}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Budget snapshot</Text>
        <Muted>
          Settled spend: {((data?.usageSummary?.settledCostCents ?? 0) / 100).toFixed(2)} /{" "}
          {((data?.usageSummary?.dailyBudgetCents ?? 0) / 100).toFixed(2)}
        </Muted>
        <Muted>
          Tokens: {data?.usageSummary?.settledTokens ?? 0} / {data?.usageSummary?.dailyTokenLimit ?? 0}
        </Muted>
      </Card>

      <ActionButton onPress={() => null} tone="secondary">
        Workspace actions stay inside tabs below
      </ActionButton>
    </Screen>
  );
}
