import { getRunErrorLabel } from "./execution-posture";

type JobLike = {
  attemptCount?: number;
  command: string | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  lastHeartbeatAt?: string | null;
  leaseExpiresAt?: string | null;
  leaseOwner?: string | null;
  payload?: Record<string, unknown>;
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

export function isJobCancelRequested(job: Pick<JobLike, "payload" | "status"> | null | undefined) {
  if (!job) {
    return false;
  }

  const payload = job.payload ?? {};
  if (typeof payload.cancelRequestedAt === "string") {
    return true;
  }

  const remoteExecution =
    payload.remoteExecution && typeof payload.remoteExecution === "object"
      ? (payload.remoteExecution as Record<string, unknown>)
      : null;
  return typeof remoteExecution?.cancelRequestedAt === "string";
}

export function getJobStatusLabel(status: string, job?: Pick<JobLike, "payload" | "status"> | null) {
  if (status === "canceling") {
    return "cancel requested";
  }

  if (status === "running" && isJobCancelRequested(job)) {
    return "cancel requested";
  }

  return status.replaceAll("_", " ");
}

export function getJobAttemptSummary(job: Pick<JobLike, "attemptCount"> | null | undefined) {
  if (!job?.attemptCount || job.attemptCount <= 1) {
    return null;
  }

  return `recovered attempt ${job.attemptCount}`;
}

export function getJobRemoteSummary(job: Pick<JobLike, "payload"> | null | undefined) {
  if (!job?.payload) {
    return null;
  }

  const remoteExecution =
    job.payload.remoteExecution && typeof job.payload.remoteExecution === "object"
      ? (job.payload.remoteExecution as Record<string, unknown>)
      : null;
  if (!remoteExecution) {
    return null;
  }

  const parts: string[] = [];
  if (typeof remoteExecution.remoteStatus === "string") {
    parts.push(`sandbox ${remoteExecution.remoteStatus.replaceAll("_", " ")}`);
  }
  if (typeof remoteExecution.cursor === "number" && remoteExecution.cursor > 0) {
    parts.push(`cursor ${String(remoteExecution.cursor)}`);
  }

  return parts.length ? parts.join(" · ") : null;
}

export function supportsJobPostSpawnInput(job: Pick<JobLike, "payload"> | null | undefined) {
  if (!job?.payload) {
    return false;
  }

  const remoteExecution =
    job.payload.remoteExecution && typeof job.payload.remoteExecution === "object"
      ? (job.payload.remoteExecution as Record<string, unknown>)
      : null;

  return remoteExecution?.postSpawnInputSupported === true;
}

export function getJobLivenessSummary(
  job: Pick<JobLike, "lastHeartbeatAt" | "leaseExpiresAt" | "status"> | null | undefined,
  now = Date.now(),
) {
  if (!job || isTerminalJobStatus(job.status)) {
    return null;
  }

  const leaseExpiry = job.leaseExpiresAt ? Date.parse(job.leaseExpiresAt) : Number.NaN;
  if (Number.isFinite(leaseExpiry) && leaseExpiry <= now) {
    return "lease expired";
  }

  const heartbeatAt = job.lastHeartbeatAt ? Date.parse(job.lastHeartbeatAt) : Number.NaN;
  if (Number.isFinite(heartbeatAt) && now - heartbeatAt >= 90_000) {
    return "worker quiet";
  }

  return null;
}

export function buildJobSummary(job: JobLike) {
  const base = `${job.type.replaceAll("_", " ")} · ${getJobStatusLabel(job.status, job)}`;
  if (job.command) {
    return `${base} · ${job.command}`;
  }

  if (job.errorMessage) {
    return `${base} · ${job.errorMessage}`;
  }

  return base;
}

export function getJobNextAction(job: JobLike | null | undefined) {
  if (!job) {
    return "Pick a recent run or submit a short command to start work.";
  }

  const livenessSummary = getJobLivenessSummary(job);
  if (livenessSummary === "lease expired") {
    return "This run may be waiting on worker recovery. Reopen shortly or inspect the latest events before retrying.";
  }
  if (livenessSummary === "worker quiet") {
    return "The worker heartbeat is stale. Refresh durable state before assuming this run is still moving.";
  }

  if (isJobCancelRequested(job) || job.status === "canceling") {
    return "Wait for sandbox confirmation, then refresh if the state still looks stale.";
  }

  switch (job.status) {
    case "queued":
      return "A worker has not claimed this run yet. Leave it in the queue or reopen later from durable history.";
    case "running":
      return "Watch the latest log lines below. Open the project only when preview output is ready.";
    case "awaiting_input":
      return "This run needs more input. Resume from chat or the owning flow before it can continue.";
    case "succeeded":
      return job.payload?.previewUrl
        ? "The latest preview is ready. Open the project when you want to inspect the result."
        : "Review the final output, then keep moving from chat or start the next run.";
    case "failed":
    case "timed_out":
    case "blocked_by_policy":
      return "Read the failure and the last log lines, then retry with a safer or more targeted command.";
    case "canceled":
      return "This run is done. Start a fresh command when you are ready.";
    default:
      return "Refresh if the state changed elsewhere, or keep this screen focused on the current run.";
  }
}

export function summarizeJobEvent(event: EventLike) {
  switch (event.eventType) {
    case "job.queued":
      return "Queued for worker pickup.";
    case "job.started":
      if (typeof event.payload.attemptCount === "number" && event.payload.attemptCount > 1) {
        return `Worker resumed attempt ${String(event.payload.attemptCount)}.`;
      }
      return "Worker started the job.";
    case "job.completed":
      return "Job completed successfully.";
    case "job.cancel_requested":
      return "Cancellation requested. Waiting for sandbox confirmation.";
    case "job.canceled":
      return "Job was canceled before completion.";
    case "job.updated":
      if (event.payload.cancelRequested === true || typeof event.payload.cancelRequestedAt === "string") {
        return "Cancellation requested. Waiting for sandbox confirmation.";
      }
      if (event.payload.recovered === true) {
        const attemptLabel =
          typeof event.payload.attemptCount === "number" && event.payload.attemptCount > 1
            ? `attempt ${String(event.payload.attemptCount)}`
            : "a recovered attempt";
        const statusLabel =
          typeof event.payload.status === "string"
            ? ` as ${String(event.payload.status).replaceAll("_", " ")}`
            : "";
        return `Worker recovered ${attemptLabel}${statusLabel}.`;
      }
      if (typeof event.payload.status === "string") {
        return `Status updated to ${String(event.payload.status).replaceAll("_", " ")}.`;
      }
      return "Job state updated.";
    case "job.failed":
      return summarizeFailedJobEvent(event.payload);
    case "policy.blocked":
      return `${getRunErrorLabel(String(event.payload.code ?? "policy_blocked"), String(event.payload.status ?? "blocked_by_policy")) ?? "Blocked by policy"}. ${String(event.payload.message ?? "Blocked by policy.")}`;
    case "usage.updated":
      return `Usage settled at ${formatCents(Number(event.payload.actualCostCents ?? 0))}.`;
    case "run.log":
      return String(event.payload.line ?? "").trim();
    case "terminal.session_created":
      return `Terminal tab ${String(event.payload.title ?? "created")} is ready.`;
    case "terminal.session_updated":
      if (typeof event.payload.status === "string") {
        return `Terminal tab is now ${String(event.payload.status).replaceAll("_", " ")}.`;
      }
      return "Terminal tab updated.";
    case "terminal.command_accepted":
      return `Accepted ${String(event.payload.command ?? "command")}.`;
    case "terminal.output":
      return String(event.payload.line ?? "").trim();
    case "terminal.input_sent":
      return `Sent ${String(event.payload.inputBytes ?? 0)} bytes of line input to the active command.`;
    case "terminal.command_finished":
      return `Command finished as ${String(event.payload.status ?? "unknown").replaceAll("_", " ")}.`;
    case "terminal.cancel_requested":
      return "Cancellation requested for the active terminal command.";
    default:
      return String(event.payload.message ?? event.eventType);
  }
}

function formatCents(cents: number) {
  return `$${(Math.max(cents, 0) / 100).toFixed(2)}`;
}

function summarizeFailedJobEvent(payload: Record<string, unknown>) {
  const code = typeof payload.code === "string" ? payload.code : null;
  const status = typeof payload.status === "string" ? payload.status : "failed";
  const message = typeof payload.message === "string" ? payload.message : "Job failed.";
  const label = getRunErrorLabel(code, status);

  return label ? `${label}. ${message}` : message;
}
