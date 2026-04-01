import type {
  BillingLane,
  BillingSummary,
  ProviderCredentialSource,
  Workspace,
  WorkspaceEntitlements,
  WorkspacePlanId,
} from "@flaude/contracts";
import { defaultWorkspaceLimits } from "./workspace-limits.js";

type WorkspaceLike = Pick<
  Workspace,
  | "billingStatus"
  | "dailyBudgetCents"
  | "dailyTokenLimit"
  | "lowCreditWarningCents"
  | "managedCreditBalanceCents"
  | "planId"
  | "status"
>;

export type WorkspacePlanDefinition = WorkspaceEntitlements & {
  defaultDailyBudgetCents: number;
  defaultDailyTokenLimit: number;
  defaultManagedCreditBalanceCents: number;
  defaultLowCreditWarningCents: number;
  hardManagedCreditCap: boolean;
  upgradeChannel: BillingSummary["upgradeChannel"];
};

export type EntitlementAction = "build" | "chat" | "deploy" | "run";

export type EntitlementDecision =
  | { allowed: true; billing: BillingSummary; entitlements: WorkspaceEntitlements }
  | {
      allowed: false;
      billing: BillingSummary;
      code: "billing_restricted" | "byok_required" | "managed_credits_exhausted" | "plan_upgrade_required";
      entitlements: WorkspaceEntitlements;
      message: string;
    };

export const DEFAULT_WORKSPACE_PLAN_ID: WorkspacePlanId = "beta_byok";

export const PLAN_CATALOG: Record<WorkspacePlanId, WorkspacePlanDefinition> = {
  beta_byok: {
    allowBuilds: true,
    allowByok: true,
    allowCli: true,
    allowDeploys: true,
    allowManagedProviders: false,
    billingLane: "operator_beta",
    defaultDailyBudgetCents: 1_500,
    defaultDailyTokenLimit: 300_000,
    defaultLowCreditWarningCents: 300,
    defaultManagedCreditBalanceCents: 0,
    hardManagedCreditCap: false,
    launchStage: "beta",
    planId: "beta_byok",
    planLabel: "Beta BYOK",
    upgradeChannel: "not_available_in_app",
  },
  pilot_managed: {
    allowBuilds: true,
    allowByok: true,
    allowCli: true,
    allowDeploys: true,
    allowManagedProviders: true,
    billingLane: "managed_hybrid",
    defaultDailyBudgetCents: defaultWorkspaceLimits.dailyBudgetCents,
    defaultDailyTokenLimit: defaultWorkspaceLimits.dailyTokenLimit,
    defaultLowCreditWarningCents: 500,
    defaultManagedCreditBalanceCents: 5_000,
    hardManagedCreditCap: true,
    launchStage: "gated",
    planId: "pilot_managed",
    planLabel: "Pilot Managed",
    upgradeChannel: "operator_admin",
  },
  team_managed: {
    allowBuilds: true,
    allowByok: true,
    allowCli: true,
    allowDeploys: true,
    allowManagedProviders: true,
    billingLane: "managed_hybrid",
    defaultDailyBudgetCents: 4_000,
    defaultDailyTokenLimit: 900_000,
    defaultLowCreditWarningCents: 1_000,
    defaultManagedCreditBalanceCents: 40_000,
    hardManagedCreditCap: true,
    launchStage: "gated",
    planId: "team_managed",
    planLabel: "Team Managed",
    upgradeChannel: "operator_admin",
  },
  enterprise: {
    allowBuilds: true,
    allowByok: true,
    allowCli: true,
    allowDeploys: true,
    allowManagedProviders: true,
    billingLane: "enterprise",
    defaultDailyBudgetCents: 12_000,
    defaultDailyTokenLimit: 2_000_000,
    defaultLowCreditWarningCents: 2_500,
    defaultManagedCreditBalanceCents: 250_000,
    hardManagedCreditCap: true,
    launchStage: "gated",
    planId: "enterprise",
    planLabel: "Enterprise",
    upgradeChannel: "web_contact",
  },
};

export function getPlanDefinition(planId: WorkspacePlanId) {
  return PLAN_CATALOG[planId] ?? PLAN_CATALOG[DEFAULT_WORKSPACE_PLAN_ID];
}

export function resolveWorkspaceEntitlements(workspace: Pick<WorkspaceLike, "planId">): WorkspaceEntitlements {
  const plan = getPlanDefinition(workspace.planId);
  return {
    allowBuilds: plan.allowBuilds,
    allowByok: plan.allowByok,
    allowCli: plan.allowCli,
    allowDeploys: plan.allowDeploys,
    allowManagedProviders: plan.allowManagedProviders,
    billingLane: plan.billingLane,
    launchStage: plan.launchStage,
    planId: plan.planId,
    planLabel: plan.planLabel,
  };
}

function getPlanNotice(input: {
  billingLane: BillingLane;
  billingStatus: Workspace["billingStatus"];
  creditState: BillingSummary["managedCreditState"];
}) {
  if (input.billingStatus === "restricted") {
    return "Billing is restricted for this workspace. New paid work stays blocked until an operator updates the plan or budget state.";
  }

  if (input.billingStatus === "past_due") {
    return "Billing is past due for this workspace. New managed work stays blocked until an operator restores the plan.";
  }

  if (input.creditState === "blocked") {
    return "Managed workspace credits are exhausted. Add credits on an operator/admin surface before sending more work.";
  }

  if (input.creditState === "warning") {
    return "Managed workspace credits are running low. Usage can continue, but the workspace is close to a hard stop.";
  }

  if (input.billingLane === "byok_only") {
    return "This workspace uses BYOK-first billing. Live provider traffic requires a workspace provider key and still stays under workspace limits.";
  }

  if (input.billingLane === "operator_beta") {
    return "This workspace is on the operator-provisioned beta lane. Billing and credit changes stay on admin surfaces, not self-serve mobile checkout.";
  }

  if (input.billingLane === "enterprise") {
    return "This workspace is on an enterprise/operator-managed lane. Commercial changes stay operator-scoped and auditable.";
  }

  return "This workspace uses managed Flaude credits with optional BYOK. Billing changes stay on operator/admin surfaces.";
}

export function resolveBillingSummary(input: {
  managedCreditForecastCents: number;
  workspace: WorkspaceLike;
}): BillingSummary {
  const plan = getPlanDefinition(input.workspace.planId);
  const entitlements = resolveWorkspaceEntitlements(input.workspace);
  const managedCreditsRemainingCents = Math.max(
    input.workspace.managedCreditBalanceCents - input.managedCreditForecastCents,
    0,
  );
  const managedCreditState = !plan.hardManagedCreditCap
    ? "included"
    : managedCreditsRemainingCents <= 0
      ? "blocked"
      : managedCreditsRemainingCents <= input.workspace.lowCreditWarningCents
        ? "warning"
        : "healthy";

  return {
    billingStatus: input.workspace.billingStatus,
    entitlements,
    lowCreditWarningCents: input.workspace.lowCreditWarningCents,
    managedCreditBalanceCents: input.workspace.managedCreditBalanceCents,
    managedCreditCommittedCents: Math.max(input.managedCreditForecastCents, 0),
    managedCreditState,
    managedCreditsRemainingCents,
    planNotice: getPlanNotice({
      billingLane: entitlements.billingLane,
      billingStatus: input.workspace.billingStatus,
      creditState: managedCreditState,
    }),
    upgradeChannel: plan.upgradeChannel,
  };
}

export function getWorkspaceDefaults(planId: WorkspacePlanId = DEFAULT_WORKSPACE_PLAN_ID) {
  const plan = getPlanDefinition(planId);
  return {
    billingStatus: plan.billingLane === "operator_beta" ? ("beta" as const) : ("active" as const),
    dailyBudgetCents: plan.defaultDailyBudgetCents,
    dailyTokenLimit: plan.defaultDailyTokenLimit,
    lowCreditWarningCents: plan.defaultLowCreditWarningCents,
    managedCreditBalanceCents: plan.defaultManagedCreditBalanceCents,
    planId: plan.planId,
  };
}

export function evaluateEntitlementAccess(input: {
  action: EntitlementAction;
  credentialSource?: ProviderCredentialSource;
  managedCreditForecastCents: number;
  workspace: WorkspaceLike;
}): EntitlementDecision {
  const entitlements = resolveWorkspaceEntitlements(input.workspace);
  const billing = resolveBillingSummary({
    managedCreditForecastCents: input.managedCreditForecastCents,
    workspace: input.workspace,
  });

  if (
    input.workspace.status === "suspended" ||
    input.workspace.billingStatus === "restricted" ||
    input.workspace.billingStatus === "past_due"
  ) {
    return {
      allowed: false,
      billing,
      code: "billing_restricted",
      entitlements,
      message: "Workspace billing is restricted. New paid work is blocked until an operator restores access.",
    };
  }

  if (input.action === "run" && !entitlements.allowCli) {
    return {
      allowed: false,
      billing,
      code: "plan_upgrade_required",
      entitlements,
      message: "This plan does not include CLI execution.",
    };
  }

  if (input.action === "build" && !entitlements.allowBuilds) {
    return {
      allowed: false,
      billing,
      code: "plan_upgrade_required",
      entitlements,
      message: "This plan does not include build artifacts.",
    };
  }

  if (input.action === "deploy" && !entitlements.allowDeploys) {
    return {
      allowed: false,
      billing,
      code: "plan_upgrade_required",
      entitlements,
      message: "This plan does not include deploy artifacts.",
    };
  }

  if (input.credentialSource === "environment_managed" && !entitlements.allowManagedProviders) {
    return {
      allowed: false,
      billing,
      code: "byok_required",
      entitlements,
      message: "This plan requires a workspace BYOK credential for live provider traffic.",
    };
  }

  if (input.credentialSource === "workspace_byok" && !entitlements.allowByok) {
    return {
      allowed: false,
      billing,
      code: "plan_upgrade_required",
      entitlements,
      message: "This plan does not allow workspace BYOK credentials.",
    };
  }

  if (input.credentialSource === "environment_managed" && billing.managedCreditState === "blocked") {
    return {
      allowed: false,
      billing,
      code: "managed_credits_exhausted",
      entitlements,
      message: "Managed workspace credits are exhausted.",
    };
  }

  return {
    allowed: true,
    billing,
    entitlements,
  };
}
