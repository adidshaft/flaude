import { describe, expect, it } from "vitest";
import {
  getJobAttemptSummary,
  getJobLivenessSummary,
  getJobNextAction,
  getJobRemoteSummary,
  buildJobSummary,
  getJobTone,
  getJobStatusLabel,
  isJobCancelRequested,
  isTerminalJobStatus,
  supportsJobPostSpawnInput,
  summarizeJobEvent,
} from "./jobs";

describe("job helpers", () => {
  it("marks terminal statuses correctly", () => {
    expect(isTerminalJobStatus("succeeded")).toBe(true);
    expect(isTerminalJobStatus("running")).toBe(false);
  });

  it("maps risky statuses to danger tone", () => {
    expect(getJobTone("failed")).toBe("danger");
    expect(getJobTone("queued")).toBe("secondary");
    expect(getJobTone("succeeded")).toBe("primary");
  });

  it("builds readable job summaries", () => {
    expect(
      buildJobSummary({
        command: "pnpm build",
        payload: {},
        status: "running",
        type: "sandbox_command",
      }),
    ).toContain("pnpm build");
  });

  it("surfaces cancel requested state before the job becomes terminal", () => {
    const job = {
      payload: {
        cancelRequestedAt: new Date().toISOString(),
      },
      status: "running",
    };

    expect(isJobCancelRequested(job)).toBe(true);
    expect(getJobStatusLabel(job.status, job)).toBe("cancel requested");
    expect(getJobStatusLabel("canceling", job)).toBe("cancel requested");
  });

  it("surfaces recovered attempt summaries", () => {
    expect(getJobAttemptSummary({ attemptCount: 2 })).toBe("recovered attempt 2");
    expect(getJobAttemptSummary({ attemptCount: 1 })).toBeNull();
  });

  it("surfaces stale worker liveness clearly", () => {
    expect(
      getJobLivenessSummary(
        {
          lastHeartbeatAt: "2026-03-31T00:00:00.000Z",
          leaseExpiresAt: "2026-03-31T00:01:00.000Z",
          status: "running",
        },
        Date.parse("2026-03-31T00:03:00.000Z"),
      ),
    ).toBe("lease expired");
  });

  it("summarizes remote execution cursor state", () => {
    expect(
      getJobRemoteSummary({
        payload: {
          remoteExecution: {
            cursor: 5,
            remoteStatus: "running",
          },
        },
      }),
    ).toBe("sandbox running · cursor 5");
  });

  it("surfaces post-spawn input support from the projected remote state", () => {
    expect(
      supportsJobPostSpawnInput({
        payload: {
          remoteExecution: {
            postSpawnInputSupported: true,
          },
        },
      }),
    ).toBe(true);
    expect(
      supportsJobPostSpawnInput({
        payload: {
          remoteExecution: {
            postSpawnInputSupported: false,
          },
        },
      }),
    ).toBe(false);
  });

  it("summarizes recovered worker events clearly", () => {
    expect(
      summarizeJobEvent({
        createdAt: new Date().toISOString(),
        eventType: "job.updated",
        payload: {
          attemptCount: 2,
          recovered: true,
          status: "canceling",
        },
      }),
    ).toBe("Worker recovered attempt 2 as canceling.");
  });

  it("summarizes resumed attempts when a worker restarts", () => {
    expect(
      summarizeJobEvent({
        createdAt: new Date().toISOString(),
        eventType: "job.started",
        payload: {
          attemptCount: 3,
        },
      }),
    ).toBe("Worker resumed attempt 3.");
  });

  it("summarizes usage update events", () => {
    expect(
      summarizeJobEvent({
        createdAt: new Date().toISOString(),
        eventType: "usage.updated",
        payload: { actualCostCents: 25 },
      }),
    ).toContain("$0.25");
  });

  it("summarizes canceled jobs clearly", () => {
    expect(
      summarizeJobEvent({
        createdAt: new Date().toISOString(),
        eventType: "job.canceled",
        payload: {},
      }),
    ).toContain("canceled");
  });

  it("summarizes explicit cancel request events clearly", () => {
    expect(
      summarizeJobEvent({
        createdAt: new Date().toISOString(),
        eventType: "job.cancel_requested",
        payload: {
          cancelRequested: true,
          cancelRequestedAt: new Date().toISOString(),
          status: "canceling",
        },
      }),
    ).toContain("Cancellation requested");
  });

  it("summarizes execution failures with a stable label", () => {
    expect(
      summarizeJobEvent({
        createdAt: new Date().toISOString(),
        eventType: "job.failed",
        payload: {
          code: "sandbox_failed",
          message: "Command exited with status 1.",
          status: "failed",
        },
      }),
    ).toBe("Sandbox command failed. Command exited with status 1.");
  });

  it("summarizes cancel-request updates clearly", () => {
    expect(
      summarizeJobEvent({
        createdAt: new Date().toISOString(),
        eventType: "job.updated",
        payload: {
          cancelRequested: true,
          cancelRequestedAt: new Date().toISOString(),
          status: "running",
        },
      }),
    ).toContain("Cancellation requested");
  });

  it("maps current run state into a clear next action", () => {
    expect(
      getJobNextAction({
        command: "pnpm build",
        lastHeartbeatAt: new Date(Date.now() - 120_000).toISOString(),
        leaseExpiresAt: null,
        payload: {},
        status: "running",
        type: "sandbox_command",
      }),
    ).toContain("heartbeat is stale");

    expect(
      getJobNextAction({
        command: "pnpm build",
        payload: { previewUrl: "/preview/123" },
        status: "succeeded",
        type: "build",
      }),
    ).toContain("preview is ready");
  });
});
