import type { ApiBillingSummary, ApiWorkspaceSummary } from "./api";

type Tone = "danger" | "neutral" | "primary" | "success" | "warning";

export type WorkspaceAccessContext = {
  billingStatus?: ApiBillingSummary["billingStatus"] | null;
  planId?: ApiWorkspaceSummary["planId"] | null;
  status?: ApiWorkspaceSummary["status"] | null;
};

export type WorkspaceAccessBanner = {
  actionLabel: string;
  detail: string;
  tone: Tone;
  title: string;
};

export type EmptySurfaceName = "chat" | "home" | "projects" | "usage";

export type EmptySurfacePrompt = {
  actionLabel: string;
  detail: string;
  secondaryActionLabel?: string;
  tone: Tone;
  title: string;
};

export function getWorkspaceAccessBanner(context: WorkspaceAccessContext | null | undefined): WorkspaceAccessBanner | null {
  if (!context) {
    return null;
  }

  if (context.status === "suspended") {
    return {
      actionLabel: "Open More",
      detail: "This workspace is suspended, so the mobile shell should stay read-only until an operator restores access.",
      tone: "danger",
      title: "Workspace suspended",
    };
  }

  if (context.billingStatus === "restricted") {
    return {
      actionLabel: "Open More",
      detail: "Billing is restricted for this workspace, so managed work stays blocked until an operator restores the plan.",
      tone: "danger",
      title: "Billing restricted",
    };
  }

  if (context.planId === "beta_byok") {
    return {
      actionLabel: "Review access",
      detail:
        "This workspace is operator-gated beta and BYOK-first. Live provider calls use workspace keys, while billing and entitlement changes stay on web or admin surfaces.",
      tone: "primary",
      title: "Invited beta access",
    };
  }

  if (context.planId === "pilot_managed" || context.planId === "team_managed") {
    return {
      actionLabel: "Review providers",
      detail:
        "This workspace can use managed live providers when provisioned, but billing and entitlement changes still stay operator-scoped.",
      tone: "primary",
      title: "Managed beta access",
    };
  }

  if (context.planId === "enterprise") {
    return {
      actionLabel: "Review providers",
      detail:
        "This workspace is operator-managed and may use BYOK or managed live providers when provisioned. Billing changes still stay outside the app.",
      tone: "success",
      title: "Enterprise access",
    };
  }

  return null;
}

export function getEmptySurfacePrompt(surface: EmptySurfaceName): EmptySurfacePrompt {
  switch (surface) {
    case "chat":
      return {
        actionLabel: "Send first prompt",
        detail:
          "Send the first prompt or reopen a thread. Every chat thread keeps its own provider, model, and Planning or Fast posture.",
        secondaryActionLabel: "Choose thread",
        tone: "neutral",
        title: "Start a durable chat lane",
      };
    case "projects":
      return {
        actionLabel: "Open chat",
        detail:
          "Create or reopen a chat lane to seed the first project, then return here to keep files, previews, and delivery posture together.",
        secondaryActionLabel: "Review access",
        tone: "neutral",
        title: "No projects yet",
      };
    case "usage":
      return {
        actionLabel: "Open chat",
        detail:
          "Estimated and settled entries appear after the first completed chat, CLI, build, or deploy. Managed credits only matter for managed live providers.",
        secondaryActionLabel: "Open CLI",
        tone: "neutral",
        title: "No usage entries yet",
      };
    case "home":
    default:
      return {
        actionLabel: "Start chat",
        detail:
          "Start a chat to create the first durable lane, open Projects to seed a project, or review access in More.",
        secondaryActionLabel: "Open More",
        tone: "neutral",
        title: "No recent work yet",
      };
  }
}
