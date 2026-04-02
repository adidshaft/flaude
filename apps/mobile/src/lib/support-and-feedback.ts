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
  routeLabel: string;
  runtimeModeLabel: string | null;
  riskEventCount: number;
  screenLabel: string;
  unreadCount: number;
};

export type SupportActionResult = {
  mailUnavailable: boolean;
  message: string;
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
  return "Use this space to report bugs, blocked states, or confusing behavior with the current workspace context attached.";
}

export function getSupportPostureDetail() {
  return "The report opens with workspace, route, plan, billing, runtime, and device details already filled in so you can describe the problem quickly.";
}

export function getSupportDeliverySummary() {
  return "Report issue opens a mail draft when the device can handle mail links. Share note is the fallback if the mail app cannot open.";
}

export function getSupportFallbackDetail() {
  return "If the device cannot open a mail draft, use Share note or paste the same note into another tracker.";
}

export function getSupportShareTitle() {
  return "Flaude support note";
}

export function buildSupportIssueSubject(input: Pick<SupportBriefInput, "screenLabel" | "currentWorkspaceName">) {
  const workspaceName = input.currentWorkspaceName?.trim();
  return workspaceName
    ? `Flaude support note: ${input.screenLabel} in ${workspaceName}`
    : `Flaude support note: ${input.screenLabel}`;
}

export function buildSupportIssueBrief(input: SupportBriefInput) {
  return [
    "Flaude support note",
    "",
    `Surface: ${input.screenLabel}`,
    `Route: ${formatContextValue(input.routeLabel)}`,
    `Workspace: ${formatContextValue(input.currentWorkspaceName)} (${formatContextValue(input.currentWorkspaceId)})`,
    `Plan: ${formatContextValue(input.currentWorkspacePlanId)}`,
    `Billing status: ${formatContextValue(input.currentWorkspaceBillingStatus)}`,
    `Workspace status: ${formatContextValue(input.currentWorkspaceStatus)}`,
    `Access summary: ${input.releaseChannelLabel} / ${input.billingChannelLabel}`,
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

export async function openSupportIssueDraft(options: {
  input: SupportBriefInput;
  openUrl: (href: string) => Promise<void>;
  trackOpened: () => Promise<unknown>;
}): Promise<SupportActionResult> {
  try {
    const href = buildSupportIssueMailtoUrl(options.input);
    await options.openUrl(href);
    await options.trackOpened().catch(() => undefined);
    return {
      mailUnavailable: false,
      message: "Support draft opened with the current workspace context.",
    };
  } catch (error) {
    return {
      mailUnavailable: true,
      message:
        error instanceof Error
          ? `Could not open a mail draft on this device. ${getSupportFallbackDetail()}`
          : "Could not open a mail draft on this device. Use Share note instead.",
    };
  }
}

export async function shareSupportIssueNote(options: {
  input: SupportBriefInput;
  share: (payload: { message: string; title: string }) => Promise<unknown>;
  trackOpened: () => Promise<unknown>;
}): Promise<SupportActionResult> {
  try {
    await options.share({
      message: buildSupportIssueBrief(options.input),
      title: getSupportShareTitle(),
    });
    await options.trackOpened().catch(() => undefined);
    return {
      mailUnavailable: false,
      message: "Support note is ready to share.",
    };
  } catch (error) {
    return {
      mailUnavailable: false,
      message: error instanceof Error ? error.message : "Unable to share the support note.",
    };
  }
}
