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

function clampRatio(value: number, total: number) {
  if (!Number.isFinite(total) || total <= 0) {
    return 0;
  }

  return Math.max(0, Math.min(value / total, 1));
}
