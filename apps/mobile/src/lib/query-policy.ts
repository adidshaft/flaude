type JobLike = {
  status?: string | null;
};

type UsageReconciliationLike = {
  costDriftCents?: number | null;
  pendingEntries?: number | null;
  pendingEstimatedCostCents?: number | null;
  pendingEstimatedTokens?: number | null;
  tokenDrift?: number | null;
} | null;

function isTerminalStatus(status: string | null | undefined) {
  return (
    status === "succeeded" ||
    status === "failed" ||
    status === "canceled" ||
    status === "timed_out" ||
    status === "blocked_by_policy"
  );
}

export function hasActiveJobs(jobs: JobLike[] | null | undefined) {
  return (jobs ?? []).some((job) => !isTerminalStatus(job.status ?? null));
}

export function hasUsageSettlementAttention(reconciliation: UsageReconciliationLike) {
  if (!reconciliation) {
    return false;
  }

  return (
    (reconciliation.pendingEntries ?? 0) > 0 ||
    (reconciliation.pendingEstimatedCostCents ?? 0) > 0 ||
    (reconciliation.pendingEstimatedTokens ?? 0) > 0 ||
    (reconciliation.costDriftCents ?? 0) > 0 ||
    (reconciliation.tokenDrift ?? 0) > 0
  );
}

export function shouldFetchDetailedChatUsage(options: {
  jobs?: JobLike[] | null;
  runtimeMode?: "live" | "mock" | null;
  screenActive: boolean;
  workspaceId?: string | null;
}) {
  if (!options.screenActive || !options.workspaceId) {
    return false;
  }

  if (options.runtimeMode === "live") {
    return true;
  }

  return hasActiveJobs(options.jobs);
}

export function getJobsListRefetchInterval(screenActive: boolean, jobs?: JobLike[] | null) {
  if (!screenActive || !hasActiveJobs(jobs)) {
    return false;
  }

  return 12_000;
}

export function getActiveJobRefetchInterval(options: {
  realtimeConnected: boolean;
  screenActive: boolean;
  status?: string | null;
}) {
  if (!options.screenActive || options.realtimeConnected || isTerminalStatus(options.status ?? null)) {
    return false;
  }

  return 4_000;
}

export function getUsageRefetchInterval(screenActive: boolean, reconciliation: UsageReconciliationLike) {
  if (!screenActive || !hasUsageSettlementAttention(reconciliation)) {
    return false;
  }

  return 12_000;
}
