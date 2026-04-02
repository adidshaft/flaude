type Tone = "danger" | "neutral" | "primary" | "success" | "warning";

export type MoreQuickAction = {
  detail: string;
  icon: "activity" | "life-buoy" | "shield" | "user";
  id: "account" | "control_center" | "support" | "usage";
  title: string;
  tone: Tone;
};

export function buildMoreQuickActions(input: {
  canAccessControlCenter: boolean;
  riskEventCount: number;
  settledCostCents: number;
  unreadCount: number;
  workspaceStatus: string | null;
}) {
  const actions: MoreQuickAction[] = [
    {
      detail:
        input.settledCostCents > 0
          ? `Spend and budget truth are available, with ${input.unreadCount} alert${input.unreadCount === 1 ? "" : "s"} nearby.`
          : "Open settled spend, forecast, and budget posture without implying self-serve billing changes.",
      icon: "activity",
      id: "usage",
      title: "Usage",
      tone: input.unreadCount > 0 ? "warning" : "primary",
    },
    {
      detail:
        input.workspaceStatus === "suspended"
          ? "Report launch blockers or workspace confusion with a prefilled beta support note."
          : "Report bugs, share beta feedback, or capture confusing states with a prefilled support note.",
      icon: "life-buoy",
      id: "support",
      title: "Support",
      tone: input.riskEventCount > 0 ? "warning" : "neutral",
    },
    {
      detail:
        input.workspaceStatus === "active"
          ? "Profile, workspace switching, device state, and sign-out live here."
          : "Account and workspace controls are available, but the current workspace needs review.",
      icon: "user",
      id: "account",
      title: "Account",
      tone: input.workspaceStatus === "active" ? "neutral" : "warning",
    },
  ];

  if (input.canAccessControlCenter) {
    actions.push({
      detail:
        input.riskEventCount > 0
          ? `${input.riskEventCount} runtime or policy item${input.riskEventCount === 1 ? "" : "s"} need review.`
          : "Operator-only rollout, runtime, and execution controls stay here.",
      icon: "shield",
      id: "control_center",
      title: "Control Center",
      tone: input.riskEventCount > 0 ? "warning" : "success",
    });
  }

  return actions;
}
