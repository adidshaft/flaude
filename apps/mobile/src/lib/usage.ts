type UsageBreakdownRow = {
  actualCostCents: number;
  actualTokens: number;
  category: string;
  estimateCostCents: number;
  estimateTokens: number;
  pendingCount: number;
  settledCount: number;
};

type UsageSummaryLike = {
  dailyBudgetCents: number;
  dailyTokenLimit: number;
  estimatedCostCents: number;
  estimatedTokens: number;
  settledCostCents: number;
  settledTokens: number;
} | null;

type UsageThresholds = {
  budgetRemainingCents: number;
  budgetState: "healthy" | "warning" | "blocked";
  tokenState: "healthy" | "warning" | "blocked";
  tokensRemaining: number;
};

type UsageReconciliationLike = {
  costDriftCents: number;
  pendingEntries: number;
  pendingEstimatedCostCents: number;
  pendingEstimatedTokens: number;
  settledEntries: number;
  tokenDrift: number;
} | null;

type UsageEntryLike = {
  actualCostCents: number;
  category: string;
  estimateCostCents: number;
  metadata: Record<string, unknown>;
  status: string;
};

export function formatCurrencyCents(cents: number) {
  return `$${(Math.max(cents, 0) / 100).toFixed(2)}`;
}

export function getThresholdTone(state: "healthy" | "warning" | "blocked"): "primary" | "warning" | "danger" {
  if (state === "blocked") {
    return "danger";
  }

  if (state === "warning") {
    return "warning";
  }

  return "primary";
}

export function calculateUsageProgress(summary: UsageSummaryLike) {
  if (!summary) {
    return {
      budgetRatio: 0,
      tokenRatio: 0,
    };
  }

  return {
    budgetRatio: clampRatio(summary.settledCostCents, summary.dailyBudgetCents),
    tokenRatio: clampRatio(summary.settledTokens, summary.dailyTokenLimit),
  };
}

export function sortBreakdownRows(rows: UsageBreakdownRow[]) {
  return [...rows].sort((left, right) => {
    if (right.actualCostCents !== left.actualCostCents) {
      return right.actualCostCents - left.actualCostCents;
    }

    return right.estimateCostCents - left.estimateCostCents;
  });
}

export function buildUsageHeadline(summary: UsageSummaryLike, thresholds: UsageThresholds | null) {
  if (!summary || !thresholds) {
    return "Usage will appear after the first settled job.";
  }

  return `${formatCurrencyCents(thresholds.budgetRemainingCents)} left today · ${thresholds.tokensRemaining.toLocaleString()} tokens left`;
}

export function describeUsageSettlement(summary: UsageSummaryLike, reconciliation: {
  costDriftCents?: number;
  pendingEntries?: number;
  pendingEstimatedCostCents?: number;
  pendingEstimatedTokens?: number;
  settledEntries?: number;
  tokenDrift?: number;
} | null) {
  if (!summary || !reconciliation) {
    return "Settled cost appears after the first completed job. Pending estimates stay separate until the ledger settles them.";
  }

  const pendingEntries = reconciliation.pendingEntries ?? 0;
  const pendingCost = reconciliation.pendingEstimatedCostCents ?? 0;
  const driftCost = reconciliation.costDriftCents ?? 0;
  const pendingTokens = reconciliation.pendingEstimatedTokens ?? 0;

  if (pendingEntries <= 0 && pendingCost <= 0 && driftCost <= 0 && pendingTokens <= 0) {
    return "Ledger is clear. Settled totals match the current finished work.";
  }

  return `${formatCurrencyCents(summary.settledCostCents)} settled so far · ${formatCurrencyCents(pendingCost)} still pending across ${pendingEntries} unsettled job${pendingEntries === 1 ? "" : "s"}.`;
}

export function getUsageEntryTruthLabel(entry: {
  actualCostCents: number;
  estimateCostCents: number;
  status: string;
}) {
  if (entry.status === "settled") {
    return `${formatCurrencyCents(entry.actualCostCents)} settled`;
  }

  if (entry.status === "reversed") {
    return "Reversed";
  }

  return `${formatCurrencyCents(entry.estimateCostCents)} estimated`;
}

export function buildUsageSettlementSummary(reconciliation: UsageReconciliationLike | null) {
  if (!reconciliation) {
    return "Settlement detail appears after the first estimated or settled entry.";
  }

  if (
    reconciliation.pendingEntries <= 0 &&
    reconciliation.pendingEstimatedCostCents <= 0 &&
    reconciliation.costDriftCents <= 0 &&
    reconciliation.tokenDrift <= 0
  ) {
    return "All visible usage is settled. No pending provider estimates are waiting to reconcile.";
  }

  const parts = [
    `${reconciliation.pendingEntries.toLocaleString()} pending entries`,
    `${formatCurrencyCents(reconciliation.pendingEstimatedCostCents)} still estimated`,
  ];
  if (reconciliation.costDriftCents > 0) {
    parts.push(`${formatCurrencyCents(reconciliation.costDriftCents)} drift`);
  }

  return parts.join(" · ");
}

export function getUsageEntryStatusLabel(entry: UsageEntryLike) {
  if (entry.status === "settled") {
    return "Settled";
  }

  if (entry.status === "estimated") {
    const settlementSource = String(entry.metadata.settlementSource ?? "");
    return settlementSource === "estimated_fallback" ? "Estimated fallback" : "Pending settlement";
  }

  if (entry.status === "reversed") {
    return "Reversed";
  }

  return entry.status.replaceAll("_", " ");
}

export function getUsageEntryAmountLabel(entry: UsageEntryLike) {
  if (entry.status === "settled") {
    return `${formatCurrencyCents(entry.actualCostCents)} settled`;
  }

  if (entry.status === "reversed") {
    return "Removed from forecast";
  }

  return `${formatCurrencyCents(entry.estimateCostCents)} estimated`;
}

function clampRatio(value: number, total: number) {
  if (!Number.isFinite(total) || total <= 0) {
    return 0;
  }

  return Math.max(0, Math.min(value / total, 1));
}
