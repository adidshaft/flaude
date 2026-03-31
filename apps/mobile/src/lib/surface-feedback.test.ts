import { describe, expect, it } from "vitest";
import { getFreshnessState, getSurfaceErrorSummary } from "./surface-feedback";

describe("surface feedback helpers", () => {
  it("maps expired sessions into a non-retryable auth state", () => {
    expect(getSurfaceErrorSummary({ code: "auth_expired", status: 401 })).toEqual({
      detail: "Sign in again before Flaude can reload this workspace.",
      retryable: false,
      title: "Session expired",
      tone: "danger",
    });
  });

  it("maps retryable network issues into reconnect copy", () => {
    expect(getSurfaceErrorSummary({ code: "network_unavailable", retryable: true })).toMatchObject({
      retryable: true,
      title: "Connection issue",
      tone: "warning",
    });
  });

  it("describes freshness states from snapshot age", () => {
    expect(getFreshnessState(undefined)).toMatchObject({
      label: "checking",
      tone: "neutral",
    });
    expect(getFreshnessState(100_000, { now: 130_000 })).toMatchObject({
      label: "fresh",
      tone: "neutral",
    });
    expect(getFreshnessState(100_000, { now: 170_000 })).toMatchObject({
      label: "aging",
      tone: "primary",
    });
    expect(getFreshnessState(100_000, { now: 260_000 })).toMatchObject({
      label: "stale",
      tone: "warning",
    });
  });
});
