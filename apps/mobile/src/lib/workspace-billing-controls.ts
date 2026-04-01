export type WorkspaceBillingPlanId = "beta_byok" | "pilot_managed" | "team_managed" | "enterprise";
export type WorkspaceBillingStatus = "beta" | "active" | "past_due" | "restricted";
export type WorkspaceOperationalStatus = "active" | "suspended";

export type WorkspaceBillingControlDraft = {
  billingStatus: WorkspaceBillingStatus;
  lowCreditWarningCents: number;
  managedCreditBalanceCents: number;
  planId: WorkspaceBillingPlanId;
  status: WorkspaceOperationalStatus;
};

export type WorkspaceBillingControlPreview = {
  guidance: string;
  summary: string;
  warnings: string[];
};

export function parseRequiredWholeNumberField(label: string, value: string) {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error(`${label} is required before saving workspace controls.`);
  }

  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`${label} must be a whole number.`);
  }

  return Number(trimmed);
}

export function validateWorkspaceBillingControlDraft(draft: WorkspaceBillingControlDraft) {
  if (draft.planId !== "beta_byok" && draft.lowCreditWarningCents > draft.managedCreditBalanceCents) {
    throw new Error("Low-credit warning cannot exceed managed credits for a managed-credit plan.");
  }
}

export function describeWorkspaceBillingControlDraft(
  draft: WorkspaceBillingControlDraft,
): WorkspaceBillingControlPreview {
  const warnings: string[] = [];

  if (draft.billingStatus === "restricted") {
    warnings.push("New managed work stays blocked until an operator restores billing access.");
  } else if (draft.billingStatus === "past_due") {
    warnings.push("New managed work pauses until billing is restored.");
  }

  if (draft.status === "suspended") {
    warnings.push("The workspace stays operationally suspended even if billing remains active.");
  }

  if (draft.planId !== "beta_byok" && draft.managedCreditBalanceCents === 0) {
    warnings.push("Managed-provider work will hard-stop immediately because the workspace has no managed credits.");
  }

  if (draft.planId !== "beta_byok" && draft.lowCreditWarningCents > draft.managedCreditBalanceCents) {
    warnings.push("Low-credit warning exceeds the remaining managed credits and would trigger immediately.");
  }

  if (draft.planId === "beta_byok" && draft.managedCreditBalanceCents > 0) {
    warnings.push("Managed credits remain stored, but Beta BYOK does not debit them on the live path.");
  }

  switch (draft.planId) {
    case "beta_byok":
      return {
        guidance: "Upgrades stay outside the app. Move to a managed plan through operator/admin provisioning only.",
        summary:
          "This workspace stays on BYOK-first beta access. Managed providers remain unavailable, while workspace budgets and token caps still apply.",
        warnings,
      };
    case "pilot_managed":
      return {
        guidance: "Plan and credit changes stay operator-admin only. No in-app purchase or self-serve upgrade path exists.",
        summary:
          "This workspace keeps managed-provider access plus BYOK. Managed credits enforce a hard stop when the balance runs out.",
        warnings,
      };
    case "team_managed":
      return {
        guidance: "Plan and credit changes stay operator-admin only. Keep credits and warnings aligned before saving.",
        summary:
          "This workspace keeps team-managed provider access plus BYOK with higher default budget and token ceilings.",
        warnings,
      };
    default:
      return {
        guidance: "Enterprise packaging stays contact-led or contract-backed. Commercial changes remain operator-scoped and auditable.",
        summary:
          "This workspace keeps enterprise managed-provider access plus BYOK with the largest default credit and usage envelope.",
        warnings,
      };
  }
}
