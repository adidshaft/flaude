export type SupportBriefInput = {
  billingChannelLabel: string;
  currentWorkspaceBillingStatus: string | null;
  currentWorkspaceId: string | null;
  currentWorkspaceName: string | null;
  currentWorkspacePlanId: string | null;
  currentWorkspaceStatus: string | null;
  deviceId: string;
  notificationRegistrationStatus: string | null;
  releaseChannelLabel: string;
  runtimeModeLabel: string | null;
  riskEventCount: number;
  screenLabel: string;
  unreadCount: number;
};

function formatContextValue(value: string | null, fallback = "unknown") {
  const trimmed = value?.trim();
  return trimmed ? trimmed : fallback;
}

export function getSupportPostureLabel(input: Pick<SupportBriefInput, "currentWorkspaceStatus" | "currentWorkspaceBillingStatus">) {
  if (input.currentWorkspaceStatus === "suspended") {
    return "Workspace suspended";
  }

  if (input.currentWorkspaceBillingStatus === "restricted") {
    return "Billing restricted";
  }

  return "Beta support";
}

export function getSupportPostureSummary() {
  return "Use this lane to report bugs, blocked states, or confusing beta behavior with the current launch posture attached.";
}

export function getSupportPostureDetail() {
  return "The report opens with workspace, plan, billing, runtime, and device context already filled in so you can describe the problem quickly.";
}

export function getSupportDeliverySummary() {
  return "Report issue opens a mail draft when the device can handle mail links. Share brief is the fallback if the mail app cannot open.";
}

export function getSupportFallbackDetail() {
  return "If the device cannot open a mail draft, use Share brief or paste the same brief into another tracker.";
}

export function buildSupportIssueSubject(input: Pick<SupportBriefInput, "screenLabel" | "currentWorkspaceName">) {
  const workspaceName = input.currentWorkspaceName?.trim();
  return workspaceName
    ? `Flaude beta issue: ${input.screenLabel} in ${workspaceName}`
    : `Flaude beta issue: ${input.screenLabel}`;
}

export function buildSupportIssueBrief(input: SupportBriefInput) {
  return [
    "Flaude beta support brief",
    "",
    `Surface: ${input.screenLabel}`,
    `Workspace: ${formatContextValue(input.currentWorkspaceName)} (${formatContextValue(input.currentWorkspaceId)})`,
    `Plan: ${formatContextValue(input.currentWorkspacePlanId)}`,
    `Billing status: ${formatContextValue(input.currentWorkspaceBillingStatus)}`,
    `Workspace status: ${formatContextValue(input.currentWorkspaceStatus)}`,
    `Release posture: ${input.releaseChannelLabel} / ${input.billingChannelLabel}`,
    `Runtime mode: ${formatContextValue(input.runtimeModeLabel)}`,
    `Notifications: ${formatContextValue(input.notificationRegistrationStatus)}`,
    `Unread alerts: ${input.unreadCount}`,
    `Risk events: ${input.riskEventCount}`,
    `Device: ${input.deviceId}`,
    "",
    "What happened:",
    "What I expected:",
    "Anything else:",
  ].join("\n");
}

export function buildSupportIssueMailtoUrl(input: SupportBriefInput) {
  const subject = buildSupportIssueSubject(input);
  const body = buildSupportIssueBrief(input);
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
