import { api, type ApiActivationCheckpoint } from "./api";

const recordedActivationKeys = new Set<string>();

function buildActivationKey(
  workspaceId: string,
  checkpoint: ApiActivationCheckpoint,
  surface: string | undefined,
) {
  return `${workspaceId}:${checkpoint}:${surface ?? "surface_unknown"}`;
}

export async function trackActivationCheckpoint(input: {
  checkpoint: ApiActivationCheckpoint;
  detail?: string;
  surface?: string;
  workspaceId: string | null | undefined;
}) {
  const workspaceId = input.workspaceId?.trim();
  if (!workspaceId) {
    return false;
  }

  const dedupeKey = buildActivationKey(workspaceId, input.checkpoint, input.surface);
  if (recordedActivationKeys.has(dedupeKey)) {
    return false;
  }

  recordedActivationKeys.add(dedupeKey);

  try {
    await api.trackActivationCheckpoint(workspaceId, {
      checkpoint: input.checkpoint,
      detail: input.detail,
      surface: input.surface,
    });
    return true;
  } catch {
    recordedActivationKeys.delete(dedupeKey);
    return false;
  }
}

export function resetActivationCheckpointTracking() {
  recordedActivationKeys.clear();
}
