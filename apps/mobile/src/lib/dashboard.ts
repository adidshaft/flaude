export type OverviewJob = {
  command: string | null;
  createdAt: string;
  id: string;
  status: string;
  type: string;
};

export type UsageEntry = {
  actualCostCents: number;
  category: string;
  createdAt: string;
  id: string;
  providerId: string | null;
  status: string;
};

export type UsageSummary = {
  dailyBudgetCents: number;
  dailyTokenLimit: number;
  estimatedCostCents: number;
  estimatedTokens?: number;
  settledCostCents: number;
  settledTokens: number;
} | null;

export type Workspace = {
  id: string;
  name: string;
  status: string;
};

const currencyFormatter = new Intl.NumberFormat("en-US", {
  currency: "USD",
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
  style: "currency",
});

const compactNumberFormatter = new Intl.NumberFormat("en-US");

export function formatMoney(cents: number) {
  return currencyFormatter.format(cents / 100);
}

export function formatCompactNumber(value: number) {
  return compactNumberFormatter.format(value);
}

export function formatRelativeTime(iso: string, reference = new Date()) {
  const deltaMs = reference.getTime() - new Date(iso).getTime();
  if (!Number.isFinite(deltaMs) || deltaMs < 0) {
    return "just now";
  }

  const deltaSeconds = Math.floor(deltaMs / 1000);
  if (deltaSeconds < 60) {
    return "just now";
  }

  const deltaMinutes = Math.floor(deltaSeconds / 60);
  if (deltaMinutes < 60) {
    return `${deltaMinutes}m ago`;
  }

  const deltaHours = Math.floor(deltaMinutes / 60);
  if (deltaHours < 24) {
    return `${deltaHours}h ago`;
  }

  const deltaDays = Math.floor(deltaHours / 24);
  return `${deltaDays}d ago`;
}

export function getJobStatusTone(status: string): "danger" | "neutral" | "primary" | "success" | "warning" {
  const normalized = status.toLowerCase();
  if (normalized === "canceling") {
    return "warning";
  }
  if (normalized.includes("fail") || normalized.includes("error") || normalized.includes("cancel")) {
    return "danger";
  }
  if (normalized.includes("succeeded") || normalized.includes("complete") || normalized.includes("settled")) {
    return "success";
  }
  if (normalized.includes("running") || normalized.includes("active") || normalized.includes("queued")) {
    return "warning";
  }
  return "neutral";
}

export function getUsageTone(value: number, total: number): "danger" | "neutral" | "primary" | "success" | "warning" {
  if (total <= 0) {
    return "neutral";
  }

  const ratio = value / total;
  if (ratio >= 1) {
    return "danger";
  }
  if (ratio >= 0.8) {
    return "warning";
  }
  if (ratio >= 0.5) {
    return "primary";
  }
  return "success";
}

export function summarizeJobs(jobs: OverviewJob[]) {
  const sorted = [...jobs].sort((left, right) => {
    const leftTime = new Date(left.createdAt).getTime();
    const rightTime = new Date(right.createdAt).getTime();
    return rightTime - leftTime;
  });

  const activeCount = sorted.filter((job) => {
    const status = job.status.toLowerCase();
    return status.includes("running") || status.includes("queued") || status.includes("active") || status === "canceling";
  }).length;
  const failedCount = sorted.filter((job) => {
    const status = job.status.toLowerCase();
    if (status === "canceling") {
      return false;
    }
    return status.includes("fail") || status.includes("error") || status.includes("cancel");
  }).length;
  const completedCount = sorted.filter((job) => {
    const status = job.status.toLowerCase();
    return status.includes("complete") || status.includes("succeed") || status.includes("settled");
  }).length;

  return {
    activeCount,
    completedCount,
    failedCount,
    latestJob: sorted[0] ?? null,
    queuedCount: sorted.filter((job) => job.status.toLowerCase().includes("queue")).length,
    sorted,
  };
}

export function summarizeUsage(summary: UsageSummary) {
  const settledCostCents = summary?.settledCostCents ?? 0;
  const estimatedCostCents = summary?.estimatedCostCents ?? 0;
  const budgetCents = summary?.dailyBudgetCents ?? 0;
  const settledTokens = summary?.settledTokens ?? 0;
  const estimatedTokens = summary?.estimatedTokens ?? settledTokens;
  const tokenLimit = summary?.dailyTokenLimit ?? 0;
  const forecastCostCents = Math.max(settledCostCents, estimatedCostCents);
  const forecastTokens = Math.max(settledTokens, estimatedTokens);
  const budgetRemainingCents = budgetCents - forecastCostCents;
  const tokenRemaining = tokenLimit - forecastTokens;

  return {
    budgetRemainingCents,
    budgetState: getUsageTone(forecastCostCents, budgetCents),
    budgetUsageRatio: budgetCents > 0 ? forecastCostCents / budgetCents : 0,
    estimatedCostCents,
    estimatedTokens,
    forecastCostCents,
    forecastTokens,
    overspendCents: estimatedCostCents - settledCostCents,
    settledCostCents,
    settledTokens,
    tokenRemaining,
    tokenState: getUsageTone(forecastTokens, tokenLimit),
    tokenUsageRatio: tokenLimit > 0 ? forecastTokens / tokenLimit : 0,
    tokenLimit,
  };
}

export function summarizeUsageEntries(entries: UsageEntry[]) {
  const groups = new Map<
    string,
    {
      actualCostCents: number;
      count: number;
      latestAt: string;
      providerCount: number;
    }
  >();

  for (const entry of entries) {
    const current = groups.get(entry.category);
    if (!current) {
      groups.set(entry.category, {
        actualCostCents: entry.actualCostCents,
        count: 1,
        latestAt: entry.createdAt,
        providerCount: entry.providerId ? 1 : 0,
      });
      continue;
    }

    current.actualCostCents += entry.actualCostCents;
    current.count += 1;
    current.latestAt = new Date(entry.createdAt).getTime() > new Date(current.latestAt).getTime() ? entry.createdAt : current.latestAt;
    if (entry.providerId) {
      current.providerCount += 1;
    }
  }

  return [...groups.entries()]
    .map(([category, aggregate]) => ({
      ...aggregate,
      category,
    }))
    .sort((left, right) => right.actualCostCents - left.actualCostCents);
}
