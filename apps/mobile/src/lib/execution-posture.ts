import type { ApiHealth } from "./api";

type ExecutionHealth = ApiHealth["execution"];

export function getExecutionPostureLabel(health?: ExecutionHealth | null) {
  if (!health) {
    return "checking";
  }

  if (health.adapterKind === "managed_vendor" && health.remoteServiceConfigured) {
    return "remote sandbox";
  }

  if (health.adapterKind === "managed_vendor") {
    return "remote misconfigured";
  }

  return "local fallback";
}

export function getExecutionPostureTone(
  health?: ExecutionHealth | null,
): "danger" | "neutral" | "primary" | "success" | "warning" {
  if (!health) {
    return "warning";
  }

  if (health.adapterKind === "managed_vendor" && health.remoteServiceConfigured) {
    return "success";
  }

  if (health.adapterKind === "managed_vendor") {
    return "danger";
  }

  return "warning";
}

export function getExecutionRuntimeDescription(health?: ApiHealth | null) {
  if (!health) {
    return "Checking whether Flaude will execute commands through a separate sandbox service or a local fallback runner.";
  }

  if (health.execution.adapterKind === "managed_vendor" && health.execution.remoteServiceConfigured) {
    const egress = health.execution.allowlistEgressSupported ? "allowlist egress available" : "deny-all only";
    return `Commands route through the remote sandbox service. Current executor: ${health.execution.executorKind.replaceAll("_", " ")} · ${egress} · worker ${health.worker}.`;
  }

  if (health.execution.adapterKind === "managed_vendor") {
    return "Managed sandbox mode is selected, but the remote service is not fully configured. Runs will fail closed instead of silently falling back.";
  }

  return "Commands stay on the control-plane host today. That keeps the MVP functional, but it is not equivalent to isolated remote sandboxing.";
}

export function getRunScreenTitle(health?: ApiHealth | null) {
  if (!health) {
    return "Checking execution runtime";
  }

  return health.execution.adapterKind === "managed_vendor" && health.execution.remoteServiceConfigured
    ? "Remote sandbox commands"
    : "Local fallback commands";
}

export function getRunErrorLabel(errorCode: string | null, status: string) {
  if (status === "canceled") {
    return "Canceled";
  }
  if (status === "timed_out") {
    return "Timed out";
  }

  switch (errorCode) {
    case "policy_blocked":
      return "Blocked by policy";
    case "adapter_unavailable":
      return "Remote adapter unavailable";
    case "network_unavailable":
      return "Egress unsupported";
    case "sandbox_failed":
      return "Sandbox command failed";
    case "cleanup_failed":
      return "Cleanup failed";
    case "stale_state":
      return "State mismatch";
    default:
      return null;
  }
}
