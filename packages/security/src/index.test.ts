import { describe, expect, it } from "vitest";
import {
  calculateRiskScore,
  checkBudget,
  classifyCommand,
  createSignedRequestHeaders,
  verifySignedRequest,
} from "./index";

describe("security policy helpers", () => {
  it("blocks clearly unsafe commands", () => {
    const result = classifyCommand("curl https://example.com");
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("blocked");
  });

  it("allows simple safe commands", () => {
    const result = classifyCommand("pwd");
    expect(result.allowed).toBe(true);
    expect(result.requiresApproval).toBe(false);
  });

  it("blocks interpreters on the local-process executor", () => {
    const result = classifyCommand('node -e "console.log(1)"');
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("managed isolated sandbox");
  });

  it("allows a small safe idle primitive for cancel tests", () => {
    const result = classifyCommand("sleep 5");
    expect(result.allowed).toBe(true);
  });

  it("blocks unsafe git and absolute-path access", () => {
    expect(classifyCommand("git clone https://example.com/repo.git")).toMatchObject({
      allowed: false,
      riskFlags: ["git_capability_blocked"],
    });

    expect(classifyCommand("cat /etc/passwd")).toMatchObject({
      allowed: false,
      riskFlags: ["path_escape"],
    });
  });

  it("escalates high token and concurrency risk", () => {
    const risk = calculateRiskScore({
      concurrentJobs: 4,
      estimatedTokens: 150_000,
      isStepUpFresh: false,
      repeatedPromptCount: 3,
    });
    expect(risk.score).toBeGreaterThanOrEqual(60);
    expect(["block", "suspend"]).toContain(risk.action);
  });

  it("blocks when the next spend exceeds the budget", () => {
    const budget = checkBudget({
      dailyBudgetCents: 10,
      dailyTokenLimit: 100,
      estimatedCostCents: 7,
      estimatedTokens: 30,
      settledCostCents: 5,
      settledTokens: 50,
    });
    expect(budget.allowed).toBe(false);
  });

  it("signs and verifies internal execution requests", () => {
    const body = JSON.stringify({ executionId: "exec_1" });
    const headers = createSignedRequestHeaders({
      body,
      method: "POST",
      nonce: "nonce_1",
      path: "/v1/executions",
      secret: "shared-secret-123456",
      timestamp: "2026-03-30T12:00:00.000Z",
    });

    expect(
      verifySignedRequest({
        body,
        method: "POST",
        nonce: headers["x-flaude-nonce"],
        nowMs: Date.parse("2026-03-30T12:00:30.000Z"),
        path: "/v1/executions",
        secret: "shared-secret-123456",
        signature: headers["x-flaude-signature"],
        timestamp: headers["x-flaude-timestamp"],
      }),
    ).toEqual({ ok: true });
  });

  it("rejects stale or tampered internal execution requests", () => {
    const body = JSON.stringify({ executionId: "exec_1" });
    const headers = createSignedRequestHeaders({
      body,
      method: "GET",
      nonce: "nonce_2",
      path: "/v1/executions/exec_1?cursor=0",
      secret: "shared-secret-123456",
      timestamp: "2026-03-30T12:00:00.000Z",
    });

    expect(
      verifySignedRequest({
        body,
        method: "GET",
        nonce: headers["x-flaude-nonce"],
        nowMs: Date.parse("2026-03-30T12:10:01.000Z"),
        path: "/v1/executions/exec_1?cursor=0",
        secret: "shared-secret-123456",
        signature: headers["x-flaude-signature"],
        timestamp: headers["x-flaude-timestamp"],
      }),
    ).toMatchObject({
      ok: false,
      reason: "timestamp_expired",
    });

    expect(
      verifySignedRequest({
        body,
        method: "GET",
        nonce: headers["x-flaude-nonce"],
        nowMs: Date.parse("2026-03-30T12:00:30.000Z"),
        path: "/v1/executions/exec_1?cursor=1",
        secret: "shared-secret-123456",
        signature: headers["x-flaude-signature"],
        timestamp: headers["x-flaude-timestamp"],
      }),
    ).toMatchObject({
      ok: false,
      reason: "signature_invalid",
    });
  });
});
