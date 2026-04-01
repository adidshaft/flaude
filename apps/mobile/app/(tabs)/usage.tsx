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
  NoticeCard,
  Pill,
  ProgressBar,
  ScreenList,
  SectionTitle,
} from "../../src/components/primitives";
import { WorkContextCard } from "../../src/components/work-context";
import { api } from "../../src/lib/api";
import { formatCompactNumber, formatRelativeTime } from "../../src/lib/dashboard";
import { getFreshnessState, getSurfaceErrorSummary } from "../../src/lib/surface-feedback";
import { useScreenActive } from "../../src/lib/use-screen-active";
import { getEmptySurfacePrompt, getWorkspaceAccessBanner } from "../../src/lib/access-states";
import {
  buildUsageHeadline,
  getBillingAccessLabel,
  getBillingConsequenceLabel,
  getBillingCreditLabel,
  getBillingLaneLabel,
  getBillingLaunchLabel,
  getBillingNextActionLabel,
  getBillingStatusLabel,
  getBillingSummaryTone,
  getBillingUpgradeLabel,
  buildUsageSettlementSummary,
  calculateUsageProgress,
  describeUsageSettlement,
  formatCurrencyCents,
  getUsageEntryAmountLabel,
  getUsageEntryStatusLabel,
  getUsageEntryTruthLabel,
  getThresholdTone,
  sortBreakdownRows,
} from "../../src/lib/usage";
import { getUsageRefetchInterval } from "../../src/lib/query-policy";
import { useSessionStore } from "../../src/state/session";
import { getWorkspaceSelection, useWorkContextStore } from "../../src/state/work-context";
import { router } from "expo-router";

type UsageView = "breakdown" | "ledger";
type UsageListItem = (ReturnType<typeof sortBreakdownRows>[number]) | (Awaited<ReturnType<typeof api.fetchUsage>>["entries"][number]);

export default function UsageScreen() {
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const screenActive = useScreenActive("usage");
  const workContext = useWorkContextStore((state) => getWorkspaceSelection(state.selectionsByWorkspace, workspaceId));
  const [showReconciliation, setShowReconciliation] = useState(false);
  const [usageView, setUsageView] = useState<UsageView>("breakdown");
  const query = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => api.fetchUsage(workspaceId!),
    queryKey: ["usage", workspaceId],
    refetchInterval: (query) => {
      const snapshot = query.state.data as Awaited<ReturnType<typeof api.fetchUsage>> | undefined;
      return getUsageRefetchInterval(screenActive, snapshot?.reconciliation ?? null);
    },
  });

  const { data } = query;
  const progress = useMemo(() => calculateUsageProgress(data?.summary ?? null), [data?.summary]);
  const breakdown = useMemo(() => sortBreakdownRows(data?.breakdown ?? []), [data?.breakdown]);
  const recentEntries = useMemo(
    () => [...(data?.entries ?? [])].sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()),
    [data?.entries],
  );
  const usageHeadline = buildUsageHeadline(data?.summary ?? null, data?.thresholds ?? null);
  const settlementSummary = buildUsageSettlementSummary(data?.reconciliation ?? null);
  const settlementDetail = describeUsageSettlement(data?.summary ?? null, data?.reconciliation ?? null);
  const freshness = getFreshnessState(query.dataUpdatedAt);
  const errorSummary = query.error ? getSurfaceErrorSummary(query.error) : null;
  const accessBanner = getWorkspaceAccessBanner({
    billingStatus: data?.billing?.billingStatus ?? null,
    planId: data?.billing?.entitlements.planId ?? data?.summary?.planId ?? null,
  });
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
          <Heading level={3}>
            {usageView === "breakdown" ? "No usage categories yet" : getEmptySurfacePrompt("usage").title}
          </Heading>
          <Muted>
            {usageView === "breakdown"
              ? "This workspace has not produced enough settled work to separate spend by category yet."
              : getEmptySurfacePrompt("usage").detail}
          </Muted>
          {usageView !== "breakdown" ? (
            <InlineRow>
              <ActionButton onPress={() => router.push("/(tabs)/chat")} size="compact" tone="primary">
                {getEmptySurfacePrompt("usage").actionLabel}
              </ActionButton>
              <ActionButton onPress={() => router.push("/(tabs)/terminal")} size="compact" tone="secondary">
                {getEmptySurfacePrompt("usage").secondaryActionLabel}
              </ActionButton>
            </InlineRow>
          ) : null}
        </Card>
      }
      ListHeaderComponent={
        <>
          <SectionTitle
            eyebrow="Usage"
            title="Spend and settlement"
            detail="Settled cost, pending estimates, and token posture stay separate so the mobile view reads like billing truth instead of raw ledger rows."
          />

          <WorkContextCard
            actions={
              <>
                <ActionButton onPress={() => router.push("/(tabs)/chat")} size="compact" tone="secondary">
                  Chat
                </ActionButton>
                <ActionButton onPress={() => router.push("/(tabs)/terminal")} size="compact" tone="secondary">
                  Terminal
                </ActionButton>
                <ActionButton onPress={() => router.push("/(tabs)/projects")} size="compact" tone="secondary">
                  Projects
                </ActionButton>
              </>
            }
            detail="Usage stays tied to the same workspace and project context as the work surfaces, so spend review feels connected to what caused it."
            items={[
              {
                detail: workspaceId ?? "Switch workspaces from More before trusting the totals below.",
                label: "Workspace",
                statusLabel: data?.thresholds?.budgetState ?? "checking",
                statusTone: getThresholdTone(data?.thresholds?.budgetState ?? "healthy"),
                value: workspaceId ?? "No workspace",
              },
              {
                detail: workContext.projectId
                  ? "Selected project context from chat, terminal, or projects."
                  : "Usage is currently showing workspace-wide totals.",
                label: "Project scope",
                statusLabel: workContext.projectId ? "focused" : "workspace",
                statusTone: workContext.projectId ? "primary" : "neutral",
                value: workContext.projectId ?? "All projects",
              },
              {
                detail: hasSettlementAttention
                  ? "Estimated and settled entries still need attention."
                  : "No drift or pending entries need follow-up right now.",
                label: "Settlement",
                statusLabel: hasSettlementAttention ? "active" : "clear",
                statusTone: hasSettlementAttention ? "warning" : "success",
                value: hasSettlementAttention ? "Review pending entries" : "Quiet",
              },
            ]}
            title="Current context"
          />

          {!workspaceId ? (
            <NoticeCard title="Workspace unavailable" tone="warning">
              Pick a workspace before reviewing budget, token, or settlement posture.
            </NoticeCard>
          ) : null}
          {accessBanner ? (
            <NoticeCard
              action={
                <ActionButton onPress={() => router.push("/(tabs)/more")} size="compact" tone="secondary">
                  {accessBanner.actionLabel}
                </ActionButton>
              }
              title={accessBanner.title}
              tone={accessBanner.tone}
            >
              {accessBanner.detail}
            </NoticeCard>
          ) : null}

          {data ? (
            <NoticeCard
              action={
                <ActionButton
                  onPress={() => void query.refetch()}
                  size="compact"
                  tone="secondary"
                >
                  Refresh usage
                </ActionButton>
              }
              title={
                query.isFetching
                  ? "Refreshing"
                  : query.isError
                    ? errorSummary?.title ?? "Usage unavailable"
                    : hasSettlementAttention
                      ? "Settlement active"
                      : "Settled snapshot"
              }
              tone={
                query.isError
                  ? "danger"
                  : query.isFetching
                    ? "primary"
                    : hasSettlementAttention
                      ? "warning"
                      : "success"
              }
            >
              {query.isError
                ? data
                  ? `${errorSummary?.detail ?? "Usage could not be loaded right now."} Showing the last durable snapshot below.`
                  : errorSummary?.detail ?? "Usage could not be loaded right now."
                : settlementSummary}
            </NoticeCard>
          ) : query.isLoading ? (
            <NoticeCard title="Loading usage" tone="primary">
              Pulling settled and estimated usage for the active workspace.
            </NoticeCard>
          ) : errorSummary ? (
            <NoticeCard
              action={
                <ActionButton onPress={() => void query.refetch()} size="compact" tone="secondary">
                  Retry usage
                </ActionButton>
              }
              title={errorSummary.title}
              tone={errorSummary.tone}
            >
              {errorSummary.detail}
            </NoticeCard>
          ) : null}

          <Card>
            <InlineRow>
              <Pill tone={getThresholdTone(data?.thresholds?.budgetState ?? "healthy")}>
                Budget {data?.thresholds?.budgetState ?? "healthy"}
              </Pill>
              <Pill tone={getThresholdTone(data?.thresholds?.tokenState ?? "healthy")}>
                Tokens {data?.thresholds?.tokenState ?? "healthy"}
              </Pill>
              <Pill tone={freshness.tone}>{freshness.label}</Pill>
            </InlineRow>
            <Heading level={1}>{formatCurrencyCents(data?.summary?.settledCostCents ?? 0)} settled</Heading>
            <Muted>{usageHeadline}</Muted>
            <Muted>{settlementDetail}</Muted>
            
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
                detail={`${formatCompactNumber(data?.summary?.estimatedTokens ?? 0)} forecast across settled and pending work`}
                label="Settled tokens"
                tone={getThresholdTone(data?.thresholds?.tokenState ?? "healthy")}
                value={formatCompactNumber(data?.summary?.settledTokens ?? 0)}
              />
              <MetricCard
                detail={`${formatCompactNumber(data?.reconciliation.pendingEntries ?? 0)} entries still waiting on settlement`}
                label="Pending estimates"
                tone={(data?.reconciliation.pendingEstimatedCostCents ?? 0) > 0 ? "warning" : "success"}
                value={formatCurrencyCents(data?.reconciliation.pendingEstimatedCostCents ?? 0)}
              />
              <MetricCard
                detail={`${formatCompactNumber(data?.reconciliation.pendingEstimatedTokens ?? 0)} pending tokens`}
                label="Estimate drift"
                tone={(data?.reconciliation.costDriftCents ?? 0) > 0 ? "warning" : "success"}
                value={formatCurrencyCents(data?.reconciliation.costDriftCents ?? 0)}
              />
            </MetricGrid>
          </Card>

          <Card compact>
            <InlineRow>
              <Pill tone={getBillingSummaryTone(data?.billing ?? null)}>
                {data?.billing?.entitlements.planLabel ?? "Billing"}
              </Pill>
              <Pill tone="neutral">{getBillingLaneLabel(data?.billing ?? null)}</Pill>
              <Pill tone={getBillingSummaryTone(data?.billing ?? null)}>
                {getBillingStatusLabel(data?.billing ?? null)}
              </Pill>
            </InlineRow>
            <InlineRow>
              <Pill
                tone={
                  data?.billing?.entitlements.launchStage === "gated"
                    ? "warning"
                    : data?.billing?.entitlements.launchStage === "beta"
                      ? "primary"
                      : "success"
                }
              >
                {getBillingLaunchLabel(data?.billing ?? null)}
              </Pill>
              <Pill tone={data?.billing?.entitlements.allowManagedProviders ? "success" : "warning"}>
                {getBillingAccessLabel(data?.billing ?? null)}
              </Pill>
              <Pill tone="neutral">
                {getBillingUpgradeLabel(data?.billing ?? null)}
              </Pill>
            </InlineRow>
            <Heading level={3}>Plan and billing posture</Heading>
            <Muted>{getBillingCreditLabel(data?.billing ?? null)}</Muted>
            <Muted>{data?.billing?.planNotice ?? "Plan posture appears with workspace billing data."}</Muted>
            <NoticeCard tone={getBillingSummaryTone(data?.billing ?? null)} title={getBillingConsequenceLabel(data?.billing ?? null)}>
              {getBillingNextActionLabel(data?.billing ?? null)}
            </NoticeCard>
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
            <Muted>{freshness.detail}</Muted>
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
              <Muted>{settlementDetail}</Muted>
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
              detail={`${formatCompactNumber(item.actualTokens)} settled tokens · ${formatCurrencyCents(item.estimateCostCents)} forecast total`}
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
              detail={`${item.providerId ?? "internal"} · ${getUsageEntryStatusLabel(item)} · ${formatRelativeTime(item.createdAt)}`}
              leading={
                <InlineRow>
                  <Pill tone={item.status === "settled" ? "success" : item.status === "estimated" ? "warning" : "neutral"}>
                    {getUsageEntryStatusLabel(item)}
                  </Pill>
                  <Pill tone="neutral">{item.category}</Pill>
                </InlineRow>
              }
              title={getUsageEntryTruthLabel(item)}
              accessory={getUsageEntryAmountLabel(item)}
            />
          </Card>
        ) : null
      }
    />
  );
}
