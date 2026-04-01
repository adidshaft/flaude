type Tone = "danger" | "neutral" | "primary" | "success" | "warning";

export type MoreLane = "activity" | "device" | "providers" | "security" | "workspace";

export type MoreLaneOption = {
  accessoryLabel: string;
  accessoryTone: Tone;
  detail: string;
  id: MoreLane;
  title: string;
};

type BuildMoreLaneOptionsInput = {
  alternateWorkspaceCount: number;
  currentDeviceDeliveryCount: number;
  currentWorkspaceStatus: string | null;
  deviceStatus: string | null;
  executionPostureLabel: string | null;
  executionPostureTone: Tone;
  providerCallableNowCount: number;
  providerSavedKeyCount: number;
  riskEventCount: number;
  runtimeModeLabel: string | null;
  unreadCount: number;
};

function formatCountLabel(count: number, singular: string, plural = `${singular}s`) {
  if (count === 1) {
    return `1 ${singular}`;
  }

  return `${count} ${plural}`;
}

function getWorkspaceAccessory(input: BuildMoreLaneOptionsInput) {
  if (input.currentWorkspaceStatus === "active") {
    return {
      accessoryLabel: input.alternateWorkspaceCount > 0 ? formatCountLabel(input.alternateWorkspaceCount, "switch") : "active",
      accessoryTone: input.alternateWorkspaceCount > 0 ? ("primary" as const) : ("success" as const),
    };
  }

  if (input.currentWorkspaceStatus === "suspended") {
    return {
      accessoryLabel: "suspended",
      accessoryTone: "warning" as const,
    };
  }

  return {
    accessoryLabel: "review",
    accessoryTone: "neutral" as const,
  };
}

function getProviderAccessory(input: BuildMoreLaneOptionsInput) {
  if (input.providerCallableNowCount > 0) {
    return {
      accessoryLabel: `${input.providerCallableNowCount} live`,
      accessoryTone: "success" as const,
    };
  }

  if (input.providerSavedKeyCount > 0) {
    return {
      accessoryLabel: `${input.providerSavedKeyCount} keys`,
      accessoryTone: "primary" as const,
    };
  }

  return {
    accessoryLabel: input.runtimeModeLabel ?? "review",
    accessoryTone: input.runtimeModeLabel === "Live" ? ("warning" as const) : ("neutral" as const),
  };
}

function getDeviceAccessory(input: BuildMoreLaneOptionsInput) {
  if (input.deviceStatus === "registered") {
    return {
      accessoryLabel:
        input.currentDeviceDeliveryCount > 0
          ? formatCountLabel(input.currentDeviceDeliveryCount, "delivery", "deliveries")
          : "registered",
      accessoryTone: "success" as const,
    };
  }

  if (input.deviceStatus === "syncing") {
    return {
      accessoryLabel: "syncing",
      accessoryTone: "primary" as const,
    };
  }

  if (input.deviceStatus === "failed" || input.deviceStatus === "permission_denied" || input.deviceStatus === "mismatch") {
    return {
      accessoryLabel: "attention",
      accessoryTone: "danger" as const,
    };
  }

  if (input.deviceStatus === "revoked") {
    return {
      accessoryLabel: "revoked",
      accessoryTone: "warning" as const,
    };
  }

  return {
    accessoryLabel: "device",
    accessoryTone: "neutral" as const,
  };
}

function getSecurityAccessory(input: BuildMoreLaneOptionsInput) {
  if (input.riskEventCount > 0) {
    return {
      accessoryLabel: `${input.riskEventCount} review`,
      accessoryTone: "warning" as const,
    };
  }

  return {
    accessoryLabel: input.executionPostureLabel ?? "check",
    accessoryTone: input.executionPostureTone,
  };
}

export function buildMoreLaneOptions(input: BuildMoreLaneOptionsInput): MoreLaneOption[] {
  const workspaceAccessory = getWorkspaceAccessory(input);
  const providerAccessory = getProviderAccessory(input);
  const deviceAccessory = getDeviceAccessory(input);
  const securityAccessory = getSecurityAccessory(input);

  return [
    {
      accessoryLabel: input.unreadCount > 0 ? `${input.unreadCount} new` : "clear",
      accessoryTone: input.unreadCount > 0 ? "primary" : "neutral",
      detail: "Unread alerts, finished work, and older receipts stay together instead of splitting into separate launchers.",
      id: "activity",
      title: "Activity",
    },
    {
      ...workspaceAccessory,
      detail:
        input.alternateWorkspaceCount > 0
          ? `Switch among ${formatCountLabel(input.alternateWorkspaceCount, "alternate workspace", "alternate workspaces")} and keep release posture, step-up access, and account actions together.`
          : "Release posture, step-up access, workspace controls, and account actions stay together here.",
      id: "workspace",
      title: "Workspace & account",
    },
    {
      ...providerAccessory,
      detail:
        input.providerSavedKeyCount > 0
          ? `Provider rollout, capability truth, and ${formatCountLabel(input.providerSavedKeyCount, "saved key")} stay together in one provider lane.`
          : "Provider rollout, capability truth, and workspace provider keys stay together in one provider lane.",
      id: "providers",
      title: "Providers & models",
    },
    {
      ...deviceAccessory,
      detail: "Current-device registration, push delivery truth, and reconnect-safe notification state stay together here.",
      id: "device",
      title: "Device & notifications",
    },
    {
      ...securityAccessory,
      detail: "Execution posture, runtime boundary truth, and operator risk events stay together instead of being mixed with provider controls.",
      id: "security",
      title: "Security & execution",
    },
  ];
}
