import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { View } from "react-native";
import {
  ActionButton,
  Card,
  Heading,
  HeadingText,
  InlineRow,
  ListRow,
  MetricCard,
  MetricGrid,
  Muted,
  Pill,
  ProgressBar,
  ScreenList,
  SectionTitle,
} from "../../src/components/primitives";
import { api } from "../../src/lib/api";
import { formatCompactNumber, formatRelativeTime } from "../../src/lib/dashboard";
import { useScreenActive } from "../../src/lib/use-screen-active";
import {
  buildUsageHeadline,
  calculateUsageProgress,
  formatCurrencyCents,
  getThresholdTone,
  sortBreakdownRows,
} from "../../src/lib/usage";
import { useSessionStore } from "../../src/state/session";

type UsageView = "breakdown" | "ledger";
type UsageListItem = (ReturnType<typeof sortBreakdownRows>[number]) | (Awaited<ReturnType<typeof api.fetchUsage>>["entries"][number]);

export default function UsageScreen() {
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const screenActive = useScreenActive();
  const [showReconciliation, setShowReconciliation] = useState(false);
  const [usageView, setUsageView] = useState<UsageView>("breakdown");
  const { data } = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => api.fetchUsage(workspaceId!),
    queryKey: ["usage", workspaceId],
    refetchInterval: (query) => {
      if (!screenActive) {
        return false;
      }

      const snapshot = query.state.data as Awaited<ReturnType<typeof api.fetchUsage>> | undefined;
      const reconciliation = snapshot?.reconciliation;
      const pendingEntries = reconciliation?.pendingEntries ?? 0;
      const pendingCost = reconciliation?.pendingEstimatedCostCents ?? 0;
      const pendingTokens = reconciliation?.pendingEstimatedTokens ?? 0;
      const costDrift = reconciliation?.costDriftCents ?? 0;
      const tokenDrift = reconciliation?.tokenDrift ?? 0;

      return pendingEntries > 0 || pendingCost > 0 || pendingTokens > 0 || costDrift > 0 || tokenDrift > 0
        ? 8_000
        : false;
    },
  });

  const progress = useMemo(() => calculateUsageProgress(data?.summary ?? null), [data?.summary]);
  const breakdown = useMemo(() => sortBreakdownRows(data?.breakdown ?? []), [data?.breakdown]);
  const recentEntries = useMemo(
    () => [...(data?.entries ?? [])].sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()),
    [data?.entries],
  );
  const usageHeadline = buildUsageHeadline(data?.summary ?? null, data?.thresholds ?? null);
  const listData: UsageListItem[] = usageView === "breakdown" ? breakdown : recentEntries.slice(0, 20);
  const hasSettlementAttention =
    (data?.reconciliation.pendingEntries ?? 0) > 0 ||
    (data?.reconciliation.pendingEstimatedCostCents ?? 0) > 0 ||
    (data?.reconciliation.costDriftCents ?? 0) > 0 ||
    (data?.reconciliation.tokenDrift ?? 0) > 0;

  return (
    <ScreenList<UsageListItem>
      data={listData}
      keyExtractor={(item, index) => ("pendingCount" in item ? item.category : item.id ?? String(index))}
      ListEmptyComponent={
        <Card>
          <Muted>{usageView === "breakdown" ? "No usage categories yet." : "No settled or pending usage entries yet."}</Muted>
        </Card>
      }
      ListHeaderComponent={
        <>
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
            <Heading level={1}>{formatCurrencyCents(data?.summary?.settledCostCents ?? 0)} spent</Heading>
            <Muted>{usageHeadline}</Muted>
            
            <View style={{ marginVertical: 8, gap: 16 }}>
              <ProgressBar
                detail={`${formatCurrencyCents(data?.summary?.settledCostCents ?? 0)} of ${formatCurrencyCents(data?.summary?.dailyBudgetCents ?? 0)} budget used`}
                label="Daily Budget"
                tone={getThresholdTone(data?.thresholds?.budgetState ?? "healthy")}
                value={progress.budgetRatio}
              />
              <ProgressBar
                detail={`${formatCompactNumber(data?.summary?.settledTokens ?? 0)} of ${formatCompactNumber(data?.summary?.dailyTokenLimit ?? 0)} tokens used`}
                label="Daily Tokens"
                tone={getThresholdTone(data?.thresholds?.tokenState ?? "healthy")}
                value={progress.tokenRatio}
              />
            </View>

            <MetricGrid>
              <MetricCard
                detail={`${formatCompactNumber(data?.summary?.estimatedTokens ?? 0)} estimated`}
                label="Settled tokens"
                tone={getThresholdTone(data?.thresholds?.tokenState ?? "healthy")}
                value={formatCompactNumber(data?.summary?.settledTokens ?? 0)}
              />
              <MetricCard
                detail={`${formatCompactNumber(data?.reconciliation.pendingEntries ?? 0)} pending jobs`}
                label="Cost drift"
                tone={(data?.reconciliation.costDriftCents ?? 0) > 0 ? "warning" : "success"}
                value={formatCurrencyCents(data?.reconciliation.costDriftCents ?? 0)}
              />
              <MetricCard
                detail={`${formatCompactNumber(data?.reconciliation.pendingEstimatedTokens ?? 0)} pending tokens`}
                label="Pending spend"
                tone={(data?.reconciliation.pendingEstimatedCostCents ?? 0) > 0 ? "warning" : "neutral"}
                value={formatCurrencyCents(data?.reconciliation.pendingEstimatedCostCents ?? 0)}
              />
            </MetricGrid>
          </Card>

          <Card compact>
            <InlineRow>
              <HeadingText muted>Detail lane</HeadingText>
              <Pill tone={usageView === "breakdown" ? "primary" : "neutral"}>
                {usageView === "breakdown" ? `${breakdown.length} categories` : `${recentEntries.length} entries`}
              </Pill>
              <Pill tone={hasSettlementAttention ? "warning" : "neutral"}>
                {hasSettlementAttention ? "Settlement attention" : "Settlement clear"}
              </Pill>
            </InlineRow>
            <Muted>Open one lane at a time so the summary stays readable.</Muted>
            <InlineRow>
              <ActionButton onPress={() => setUsageView("breakdown")} size="compact" tone={usageView === "breakdown" ? "primary" : "secondary"}>
                Category breakdown
              </ActionButton>
              <ActionButton onPress={() => setUsageView("ledger")} size="compact" tone={usageView === "ledger" ? "primary" : "secondary"}>
                Ledger entries
              </ActionButton>
              <ActionButton
                onPress={() => setShowReconciliation((current) => !current)}
                size="compact"
                tone="secondary"
              >
                {showReconciliation ? "Hide settlement detail" : "Show settlement detail"}
              </ActionButton>
            </InlineRow>
          </Card>

          {showReconciliation ? (
            <Card>
              <HeadingText muted>Settlement detail</HeadingText>
              <Muted>Pending estimates and settled entries stay separate so retries and late provider settlement remain visible.</Muted>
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
          ) : null}
        </>
      }
      renderItem={({ item }) =>
        usageView === "breakdown" && "pendingCount" in item ? (
          <Card dense variant="muted">
            <ListRow
              detail={`${formatCompactNumber(item.actualTokens)} settled tokens`}
              leading={
                <InlineRow>
                  <Pill tone="primary">{item.category}</Pill>
                  <Pill tone={item.pendingCount > 0 ? "warning" : "success"}>
                    {item.pendingCount > 0 ? `${item.pendingCount} pending` : `${item.settledCount} settled`}
                  </Pill>
                </InlineRow>
              }
              title={formatCurrencyCents(item.actualCostCents)}
            />
          </Card>
        ) : "id" in item ? (
          <Card dense variant="muted">
            <ListRow
              detail={`${item.providerId ?? "internal"} · ${String(item.metadata.settlementSource ?? "pending")} · ${formatRelativeTime(item.createdAt)}`}
              leading={
                <InlineRow>
                  <Pill tone={item.status === "settled" ? "success" : item.status === "estimated" ? "warning" : "neutral"}>
                    {item.status}
                  </Pill>
                  <Pill tone="neutral">{item.category}</Pill>
                </InlineRow>
              }
              title={`${formatCurrencyCents(item.actualCostCents)} actual`}
            />
          </Card>
        ) : null
      }
    />
  );
}
