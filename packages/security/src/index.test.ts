import { describe, expect, it } from "vitest";
import {
  calculateRiskScore,
  checkBudget,
  classifyCommand,
  createSignedRequestHeaders,
  evaluateEntitlementAccess,
  getWorkspaceDefaults,
  resolveBillingSummary,
  resolveWorkspaceEntitlements,
  requiresAllowlistEgress,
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

  it("requires an isolated allowlist-capable executor for package managers", () => {
    expect(
      classifyCommand("pnpm install", {
        adapterKind: "managed_vendor",
        allowlistEgressSupported: true,
        executorKind: "managed_vendor",
      }),
    ).toMatchObject({
      allowed: true,
      riskFlags: ["allowlisted_egress_required"],
    });

    expect(
      classifyCommand("pnpm install", {
        adapterKind: "managed_vendor",
        allowlistEgressSupported: true,
        executorKind: "local_process",
      }),
    ).toMatchObject({
      allowed: false,
      riskFlags: ["package_manager_blocked"],
    });
  });

  it("surfaces whether a command requires explicit allowlist egress", () => {
    const packageManager = classifyCommand("npm install", {
      adapterKind: "managed_vendor",
      allowlistEgressSupported: true,
      executorKind: "managed_vendor",
    });
    const safeRead = classifyCommand("pwd");

    expect(requiresAllowlistEgress(packageManager)).toBe(true);
    expect(requiresAllowlistEgress(safeRead)).toBe(false);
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

  it("resolves beta BYOK entitlements and operator-beta billing defaults", () => {
    const workspace = {
      ...getWorkspaceDefaults("beta_byok"),
      status: "active" as const,
    };

    expect(resolveWorkspaceEntitlements(workspace)).toMatchObject({
      allowBuilds: true,
      allowByok: true,
      allowManagedProviders: false,
      billingLane: "operator_beta",
      launchStage: "beta",
      planId: "beta_byok",
    });

    expect(resolveBillingSummary({ managedCreditForecastCents: 950, workspace })).toMatchObject({
      billingStatus: "beta",
      managedCreditState: "included",
      upgradeChannel: "not_available_in_app",
    });
  });

  it("requires BYOK on beta BYOK workspaces when the live path is platform-managed", () => {
    const decision = evaluateEntitlementAccess({
      action: "chat",
      credentialSource: "environment_managed",
      managedCreditForecastCents: 100,
      workspace: {
        ...getWorkspaceDefaults("beta_byok"),
        status: "active",
      },
    });

    expect(decision).toMatchObject({
      allowed: false,
      code: "byok_required",
    });
  });

  it("blocks managed-provider work when credits are exhausted", () => {
    const decision = evaluateEntitlementAccess({
      action: "chat",
      credentialSource: "environment_managed",
      managedCreditForecastCents: 50,
      workspace: {
        ...getWorkspaceDefaults("pilot_managed"),
        managedCreditBalanceCents: 10,
        status: "active",
      },
    });

    expect(decision).toMatchObject({
      allowed: false,
      code: "managed_credits_exhausted",
    });
  });

  it("blocks new work when billing is restricted", () => {
    const decision = evaluateEntitlementAccess({
      action: "chat",
      credentialSource: "workspace_byok",
      managedCreditForecastCents: 50,
      workspace: {
        ...getWorkspaceDefaults("team_managed"),
        billingStatus: "restricted",
        status: "active",
      },
    });

    expect(decision).toMatchObject({
      allowed: false,
      code: "billing_restricted",
    });
  });

  it("allows BYOK chat even when managed credits are empty", () => {
    const decision = evaluateEntitlementAccess({
      action: "chat",
      credentialSource: "workspace_byok",
      managedCreditForecastCents: 500,
      workspace: {
        ...getWorkspaceDefaults("beta_byok"),
        managedCreditBalanceCents: 0,
        status: "active",
      },
    });

    expect(decision).toMatchObject({
      allowed: true,
    });
  });

  it("surfaces operator-admin and contact-led upgrade channels by plan", () => {
    expect(
      resolveBillingSummary({
        managedCreditForecastCents: 0,
        workspace: {
          ...getWorkspaceDefaults("pilot_managed"),
          status: "active",
        },
      }),
    ).toMatchObject({
      upgradeChannel: "operator_admin",
    });

    expect(
      resolveBillingSummary({
        managedCreditForecastCents: 0,
        workspace: {
          ...getWorkspaceDefaults("enterprise"),
          status: "active",
        },
      }),
    ).toMatchObject({
      upgradeChannel: "web_contact",
    });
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
