import { useMemo } from "react";
import { Text } from "react-native";
import { useQuery } from "@tanstack/react-query";
import {
  Card,
  Divider,
  InlineRow,
  MetricCard,
  MetricGrid,
  Muted,
  Pill,
  ProgressBar,
  Screen,
  SectionTitle,
} from "../../src/components/primitives";
import { api } from "../../src/lib/api";
import { formatCompactNumber, formatRelativeTime } from "../../src/lib/dashboard";
import {
  buildUsageHeadline,
  calculateUsageProgress,
  formatCurrencyCents,
  getThresholdTone,
  sortBreakdownRows,
} from "../../src/lib/usage";
import { useSessionStore } from "../../src/state/session";

export default function UsageScreen() {
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const { data } = useQuery({
    enabled: Boolean(workspaceId),
    queryFn: () => api.fetchUsage(workspaceId!),
    queryKey: ["usage", workspaceId],
    refetchInterval: 6_000,
  });

  const progress = useMemo(() => calculateUsageProgress(data?.summary ?? null), [data?.summary]);
  const breakdown = useMemo(() => sortBreakdownRows(data?.breakdown ?? []), [data?.breakdown]);
  const recentEntries = useMemo(
    () => [...(data?.entries ?? [])].sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()),
    [data?.entries],
  );
  const usageHeadline = buildUsageHeadline(data?.summary ?? null, data?.thresholds ?? null);

  return (
    <Screen>
      <SectionTitle
        eyebrow="Usage"
        title="Budget and token burn"
        detail="Estimated, pending, and settled usage stay visible together so the workspace can stop before costs get ambiguous."
      />

      <Card>
        <InlineRow>
          <Pill tone={getThresholdTone(data?.thresholds?.budgetState ?? "healthy")}>
            Budget {data?.thresholds?.budgetState ?? "healthy"}
          </Pill>
          <Pill tone={getThresholdTone(data?.thresholds?.tokenState ?? "healthy")}>
            Tokens {data?.thresholds?.tokenState ?? "healthy"}
          </Pill>
        </InlineRow>
        <Text style={{ color: "#1f1a17", fontSize: 26, fontWeight: "700" }}>
          {formatCurrencyCents(data?.summary?.settledCostCents ?? 0)} settled today
        </Text>
        <Muted>{usageHeadline}</Muted>
        <MetricGrid>
          <MetricCard
            detail={`${formatCompactNumber(data?.summary?.estimatedTokens ?? 0)} estimated tokens`}
            label="Settled tokens"
            tone={getThresholdTone(data?.thresholds?.tokenState ?? "healthy")}
            value={formatCompactNumber(data?.summary?.settledTokens ?? 0)}
          />
          <MetricCard
            detail={`${formatCompactNumber(data?.reconciliation.pendingEntries ?? 0)} pending entries`}
            label="Cost drift"
            tone={(data?.reconciliation.costDriftCents ?? 0) > 0 ? "warning" : "success"}
            value={formatCurrencyCents(data?.reconciliation.costDriftCents ?? 0)}
          />
          <MetricCard
            detail={`${formatCompactNumber(data?.reconciliation.pendingEstimatedTokens ?? 0)} pending tokens`}
            label="Pending spend"
            tone={(data?.reconciliation.pendingEstimatedCostCents ?? 0) > 0 ? "primary" : "neutral"}
            value={formatCurrencyCents(data?.reconciliation.pendingEstimatedCostCents ?? 0)}
          />
        </MetricGrid>
        <ProgressBar
          detail={`${formatCurrencyCents(data?.summary?.settledCostCents ?? 0)} of ${formatCurrencyCents(data?.summary?.dailyBudgetCents ?? 0)} settled`}
          label="Budget"
          tone={getThresholdTone(data?.thresholds?.budgetState ?? "healthy")}
          value={progress.budgetRatio}
        />
        <ProgressBar
          detail={`${formatCompactNumber(data?.summary?.settledTokens ?? 0)} of ${formatCompactNumber(data?.summary?.dailyTokenLimit ?? 0)} settled`}
          label="Tokens"
          tone={getThresholdTone(data?.thresholds?.tokenState ?? "healthy")}
          value={progress.tokenRatio}
        />
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Reconciliation</Text>
        <Muted>Pending estimates and settled entries are tracked separately so retries and late provider settlement stay visible.</Muted>
        <Divider />
        <MetricGrid>
          <MetricCard label="Settled entries" tone="success" value={formatCompactNumber(data?.reconciliation.settledEntries ?? 0)} />
          <MetricCard label="Pending entries" tone="warning" value={formatCompactNumber(data?.reconciliation.pendingEntries ?? 0)} />
          <MetricCard
            detail="Estimated minus settled tokens"
            label="Token drift"
            tone={(data?.reconciliation.tokenDrift ?? 0) > 0 ? "warning" : "neutral"}
            value={formatCompactNumber(data?.reconciliation.tokenDrift ?? 0)}
          />
        </MetricGrid>
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Category breakdown</Text>
        <Muted>See which workflows are burning budget, and whether that spend is already settled or still in flight.</Muted>
        <Divider />
        {breakdown.map((row) => (
          <Card key={row.category}>
            <InlineRow>
              <Pill tone="primary">{row.category}</Pill>
              <Pill tone={row.pendingCount > 0 ? "warning" : "success"}>
                {row.pendingCount > 0 ? `${row.pendingCount} pending` : `${row.settledCount} settled`}
              </Pill>
            </InlineRow>
            <Text style={{ color: "#1f1a17", fontSize: 16, fontWeight: "700" }}>{formatCurrencyCents(row.actualCostCents)}</Text>
            <Muted>
              {formatCompactNumber(row.actualTokens)} settled tokens · {formatCurrencyCents(row.estimateCostCents)} estimated
            </Muted>
          </Card>
        ))}
        {!breakdown.length ? <Muted>No usage categories yet.</Muted> : null}
      </Card>

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Ledger entries</Text>
        <Muted>The last few entries include provider/source hints so reconciliation issues are easier to diagnose from the phone.</Muted>
        <Divider />
        {recentEntries.slice(0, 12).map((entry) => (
          <Card key={entry.id}>
            <InlineRow>
              <Pill tone={entry.status === "settled" ? "success" : entry.status === "estimated" ? "warning" : "neutral"}>
                {entry.status}
              </Pill>
              <Pill tone="neutral">{entry.category}</Pill>
            </InlineRow>
            <Text style={{ color: "#1f1a17", fontSize: 16, fontWeight: "700" }}>
              {formatCurrencyCents(entry.actualCostCents)} actual · {formatCurrencyCents(entry.estimateCostCents)} estimated
            </Text>
            <Muted>
              {entry.providerId ?? "internal"} · {String(entry.metadata.settlementSource ?? "pending")}
            </Muted>
            <Muted>{formatRelativeTime(entry.createdAt)}</Muted>
          </Card>
        ))}
        {!recentEntries.length ? <Muted>No settled or pending usage entries yet.</Muted> : null}
      </Card>
    </Screen>
  );
}
