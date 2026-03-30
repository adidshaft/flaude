import { useMemo } from "react";
import { Text } from "react-native";
import { useQuery } from "@tanstack/react-query";
import {
  Card,
  Divider,
  InlineRow,
  MetricCard,
  MetricGrid,
  Pill,
  ProgressBar,
  Screen,
  SectionTitle,
  Muted,
} from "../../src/components/primitives";
import { api } from "../../src/lib/api";
import {
  formatCompactNumber,
  formatMoney,
  formatRelativeTime,
  summarizeUsage,
  summarizeUsageEntries,
} from "../../src/lib/dashboard";
import { useSessionStore } from "../../src/state/session";

export default function UsageScreen() {
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const { data } = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: () => api.fetchUsage(workspaceId!),
    queryKey: ["usage", workspaceId],
  });

  const usage = useMemo(() => summarizeUsage(data?.summary ?? null), [data?.summary]);
  const entryGroups = useMemo(() => summarizeUsageEntries(data?.entries ?? []), [data?.entries]);
  const recentEntries = useMemo(
    () => [...(data?.entries ?? [])].sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()),
    [data?.entries],
  );

  return (
    <Screen>
      <SectionTitle
        eyebrow="Usage"
        title="Budget and token burn"
        detail="Estimated and settled usage stay side by side so hard limits are visible before a run starts to fail."
      />

      <Card>
        <InlineRow>
          <Pill tone={usage.budgetState}>{usage.budgetState === "danger" ? "Budget blocked" : `Budget ${usage.budgetState}`}</Pill>
          <Pill tone={usage.tokenState}>{usage.tokenState === "danger" ? "Tokens blocked" : `Tokens ${usage.tokenState}`}</Pill>
        </InlineRow>
        <Text style={{ color: "#1f1a17", fontSize: 26, fontWeight: "700" }}>{formatMoney(usage.settledCostCents)} spent today</Text>
        <Muted>
          Estimated spend: {formatMoney(usage.estimatedCostCents)} · Remaining budget: {formatMoney(usage.budgetRemainingCents)}
        </Muted>
        <MetricGrid>
          <MetricCard
            detail={`${formatCompactNumber(usage.tokenRemaining)} tokens left`}
            label="Settled tokens"
            tone={usage.tokenState}
            value={formatCompactNumber(usage.settledTokens)}
          />
          <MetricCard
            detail={`${formatMoney(usage.overspendCents)} estimated drift`}
            label="Estimate drift"
            tone={usage.overspendCents > 0 ? "warning" : "neutral"}
            value={formatMoney(usage.overspendCents)}
          />
        </MetricGrid>
        <ProgressBar
          detail={`${formatMoney(usage.settledCostCents)} of ${formatMoney(data?.summary?.dailyBudgetCents ?? 0)} used`}
          label="Budget"
          tone={usage.budgetState}
          value={usage.budgetUsageRatio}
        />
        <ProgressBar
          detail={`${formatCompactNumber(usage.settledTokens)} of ${formatCompactNumber(usage.tokenLimit)} tokens settled`}
          label="Tokens"
          tone={usage.tokenState}
          value={usage.tokenUsageRatio}
        />
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Category breakdown</Text>
        <Muted>What is consuming the budget, and how much of it is still in flight.</Muted>
        <Divider />
        {entryGroups.map((entry) => (
          <Card key={entry.category}>
            <InlineRow>
              <Pill tone="primary">{entry.category}</Pill>
              <Pill tone={entry.count > 3 ? "warning" : "neutral"}>{formatCompactNumber(entry.count)} entries</Pill>
            </InlineRow>
            <Text style={{ color: "#1f1a17", fontSize: 16, fontWeight: "700" }}>{formatMoney(entry.actualCostCents)}</Text>
            <Muted>{formatRelativeTime(entry.latestAt)}</Muted>
          </Card>
        ))}
        {!entryGroups.length ? <Muted>No usage entries yet.</Muted> : null}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Ledger entries</Text>
        <Muted>Review the most recent activity without leaving the phone.</Muted>
        <Divider />
        {recentEntries.map((entry) => (
          <Card key={entry.id}>
            <InlineRow>
              <Pill tone={entry.status === "settled" ? "success" : entry.status === "pending" ? "warning" : "neutral"}>{entry.status}</Pill>
              <Pill tone="neutral">{entry.category}</Pill>
            </InlineRow>
            <Text style={{ color: "#1f1a17", fontSize: 16, fontWeight: "700" }}>{formatMoney(entry.actualCostCents)}</Text>
            <Muted>{entry.providerId ?? "provider-managed"}</Muted>
            <Muted>{formatRelativeTime(entry.createdAt)}</Muted>
          </Card>
        ))}
        {!recentEntries.length ? <Muted>No settled or pending entries yet.</Muted> : null}
      </Card>
    </Screen>
  );
}
