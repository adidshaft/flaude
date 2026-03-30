type JobLike = {
  command: string | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  status: string;
  type: string;
};

type EventLike = {
  createdAt: string;
  eventType: string;
  payload: Record<string, unknown>;
};

export function isTerminalJobStatus(status: string) {
  return ["succeeded", "failed", "canceled", "timed_out", "blocked_by_policy"].includes(status);
}

export function getJobTone(status: string): "primary" | "secondary" | "danger" {
  if (status === "succeeded") {
    return "primary";
  }

  if (["failed", "blocked_by_policy", "timed_out", "canceled"].includes(status)) {
    return "danger";
  }

  return "secondary";
}

export function getJobStatusLabel(status: string) {
  return status.replaceAll("_", " ");
}

export function buildJobSummary(job: JobLike) {
  const base = `${job.type.replaceAll("_", " ")} · ${getJobStatusLabel(job.status)}`;
  if (job.command) {
    return `${base} · ${job.command}`;
  }

  if (job.errorMessage) {
    return `${base} · ${job.errorMessage}`;
  }

  return base;
}

export function summarizeJobEvent(event: EventLike) {
  switch (event.eventType) {
    case "job.queued":
      return "Queued for worker pickup.";
    case "job.started":
      return "Worker started the job.";
    case "job.completed":
      return "Job completed successfully.";
    case "job.canceled":
      return "Job was canceled before completion.";
    case "job.failed":
      return String(event.payload.message ?? "Job failed.");
    case "policy.blocked":
      return String(event.payload.message ?? "Blocked by policy.");
    case "usage.updated":
      return `Usage settled at ${formatCents(Number(event.payload.actualCostCents ?? 0))}.`;
    case "run.log":
      return String(event.payload.line ?? "").trim();
    default:
      return String(event.payload.message ?? event.eventType);
  }
}

function formatCents(cents: number) {
  return `$${(Math.max(cents, 0) / 100).toFixed(2)}`;
}
