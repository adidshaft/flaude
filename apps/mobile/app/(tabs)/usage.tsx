import { useQuery } from "@tanstack/react-query";
import { Text } from "react-native";
import { Card, Pill, Screen, SectionTitle, Muted } from "../../src/components/primitives";
import { api } from "../../src/lib/api";
import { useSessionStore } from "../../src/state/session";

export default function UsageScreen() {
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const { data } = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: () => api.fetchUsage(workspaceId!),
    queryKey: ["usage", workspaceId],
  });

  return (
    <Screen>
      <SectionTitle
        eyebrow="Usage"
        title="Budget and token burn"
        detail="Hard caps should be visible, not mysterious. Estimated and settled usage stay visible side by side."
      />

      <Card>
        <Pill>Daily budget</Pill>
        <Text style={{ color: "#1f1a17", fontSize: 26, fontWeight: "700" }}>
          {((data?.summary?.settledCostCents ?? 0) / 100).toFixed(2)} /{" "}
          {((data?.summary?.dailyBudgetCents ?? 0) / 100).toFixed(2)}
        </Text>
        <Muted>
          Estimated tokens: {data?.summary?.estimatedTokens ?? 0} / {data?.summary?.dailyTokenLimit ?? 0}
        </Muted>
        <Muted>Settled tokens: {data?.summary?.settledTokens ?? 0}</Muted>
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Ledger entries</Text>
        {data?.entries.map((entry) => (
          <Muted key={entry.id}>
            {entry.category} · {entry.status} · {(entry.actualCostCents / 100).toFixed(2)}
            {entry.providerId ? ` · ${entry.providerId}` : ""}
          </Muted>
        ))}
      </Card>
    </Screen>
  );
}
