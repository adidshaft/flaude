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

type BillingSummaryLike = {
  billingStatus: "beta" | "active" | "past_due" | "restricted";
  entitlements: {
    allowBuilds: boolean;
    allowByok: boolean;
    allowCli: boolean;
    allowDeploys: boolean;
    allowManagedProviders: boolean;
    billingLane: "operator_beta" | "byok_only" | "managed_hybrid" | "enterprise";
    launchStage: "ready" | "beta" | "gated";
    planId: "beta_byok" | "pilot_managed" | "team_managed" | "enterprise";
    planLabel: string;
  };
  lowCreditWarningCents: number;
  managedCreditBalanceCents: number;
  managedCreditCommittedCents: number;
  managedCreditState: "included" | "healthy" | "warning" | "blocked";
  managedCreditsRemainingCents: number;
  planNotice: string;
  upgradeChannel: "operator_admin" | "web_contact" | "not_available_in_app";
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

export function getBillingSummaryTone(
  billing: BillingSummaryLike | null,
): "danger" | "primary" | "success" | "warning" {
  if (!billing) {
    return "primary";
  }

  if (billing.billingStatus === "restricted" || billing.billingStatus === "past_due" || billing.managedCreditState === "blocked") {
    return "danger";
  }

  if (billing.managedCreditState === "warning") {
    return "warning";
  }

  if (billing.managedCreditState === "healthy") {
    return "success";
  }

  return "primary";
}

export function getBillingCreditLabel(billing: BillingSummaryLike | null) {
  if (!billing) {
    return "Billing details load with the current workspace.";
  }

  if (billing.managedCreditState === "included") {
    return `${billing.entitlements.planLabel} uses operator-managed beta provisioning. BYOK live traffic stays bounded by workspace budgets and token caps instead of a managed-credit debit.`;
  }

  return `${formatCurrencyCents(billing.managedCreditsRemainingCents)} of ${formatCurrencyCents(
    billing.managedCreditBalanceCents,
  )} workspace credits remain after ${formatCurrencyCents(billing.managedCreditCommittedCents)} committed usage.`;
}

export function getBillingLaneLabel(billing: BillingSummaryLike | null) {
  if (!billing) {
    return "Billing lane unavailable";
  }

  switch (billing.entitlements.billingLane) {
    case "byok_only":
      return "BYOK-first";
    case "managed_hybrid":
      return "Managed + BYOK";
    case "enterprise":
      return "Enterprise";
    default:
      return "Operator-gated beta";
  }
}

export function getBillingStatusLabel(billing: BillingSummaryLike | null) {
  if (!billing) {
    return "Billing unknown";
  }

  switch (billing.billingStatus) {
    case "active":
      return "Billing active";
    case "beta":
      return "Billing beta";
    case "past_due":
      return "Past due";
    case "restricted":
      return "Restricted";
  }
}

export function getBillingLaunchLabel(billing: BillingSummaryLike | null) {
  if (!billing) {
    return "Launch state unknown";
  }

  switch (billing.entitlements.launchStage) {
    case "beta":
      return "Operator-gated beta";
    case "gated":
      return "Operator gated";
    default:
      return "Provisioned";
  }
}

export function getBillingUpgradeLabel(billing: BillingSummaryLike | null) {
  if (!billing) {
    return "Upgrade path unavailable";
  }

  switch (billing.upgradeChannel) {
    case "not_available_in_app":
      return "Not in app";
    case "web_contact":
      return "Contact sales";
    default:
      return "Admin only";
  }
}

export function getBillingAccessLabel(billing: BillingSummaryLike | null) {
  if (!billing) {
    return "Access unknown";
  }

  if (billing.billingStatus === "restricted") {
    return "Restricted";
  }

  if (billing.billingStatus === "past_due") {
    return "Managed paused";
  }

  return billing.entitlements.allowManagedProviders ? "Managed + BYOK" : "BYOK only";
}

export function getBillingConsequenceLabel(billing: BillingSummaryLike | null) {
  if (!billing) {
    return "Billing consequences appear when workspace billing data is available.";
  }

  if (billing.billingStatus === "restricted") {
    return "Managed-provider work is blocked for this workspace until an operator restores billing access.";
  }

  if (billing.billingStatus === "past_due") {
    return "Managed-provider work is paused because the workspace billing state is past due.";
  }

  if (billing.managedCreditState === "blocked") {
    return billing.entitlements.allowManagedProviders
      ? "Managed-provider work is paused because the workspace has exhausted its managed credits."
      : "Managed credits are exhausted, but this plan already routes live traffic through BYOK only.";
  }

  if (!billing.entitlements.allowManagedProviders) {
    return "This workspace stays on BYOK-only live access. Managed providers are not enabled on the current plan.";
  }

  if (billing.managedCreditState === "warning") {
    return "Managed-provider work can continue for now, but the workspace is close to its managed-credit hard stop.";
  }

  return "Managed-provider work is available on this workspace while BYOK remains available when configured.";
}

export function getBillingNextActionLabel(billing: BillingSummaryLike | null) {
  if (!billing) {
    return "Open Usage again after workspace billing data loads.";
  }

  if (billing.upgradeChannel === "not_available_in_app") {
    return "No upgrade or purchase flow exists in the app. Ask an operator to provision a managed plan if needed.";
  }

  if (billing.upgradeChannel === "web_contact") {
    return "Commercial changes stay contact-led. Use the approved web or operator channel instead of the app.";
  }

  if (billing.billingStatus === "restricted" || billing.billingStatus === "past_due" || billing.managedCreditState === "blocked") {
    return "Contact your workspace admin or Flaude operator before retrying managed work.";
  }

  return "Plan, credit, and billing changes stay on operator/admin surfaces, not self-serve mobile checkout.";
}

function clampRatio(value: number, total: number) {
  if (!Number.isFinite(total) || total <= 0) {
    return 0;
  }

  return Math.max(0, Math.min(value / total, 1));
}
