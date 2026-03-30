import { describe, expect, it } from "vitest";
import {
  buildJobSummary,
  getJobTone,
  getJobStatusLabel,
  isJobCancelRequested,
  isTerminalJobStatus,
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
});
