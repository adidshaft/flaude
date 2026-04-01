import type { ApiJob, ApiTerminalSession } from "./api";

function getTimestamp(value: string | null | undefined) {
  if (!value) {
    return 0;
  }

  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function sortSessions(sessions: ApiTerminalSession[]) {
  return [...sessions].sort((left, right) => {
    const leftActivity = Math.max(getTimestamp(left.lastCommandAt), getTimestamp(left.updatedAt), getTimestamp(left.createdAt));
    const rightActivity = Math.max(
      getTimestamp(right.lastCommandAt),
      getTimestamp(right.updatedAt),
      getTimestamp(right.createdAt),
    );
    return rightActivity - leftActivity;
  });
}

export function buildCliSessionGroups(sessions: ApiTerminalSession[] | null | undefined) {
  const sorted = sortSessions(sessions ?? []);
  return {
    active: sorted.filter((session) => session.status === "running"),
    archived: sorted.filter((session) => session.status === "archived"),
    idle: sorted.filter((session) => session.status === "idle"),
    recent: sorted.filter((session) => session.status !== "archived").slice(0, 6),
  };
}

export function buildRecentCommandSuggestions(
  jobs: ApiJob[] | null | undefined,
  limit = 4,
) {
  const seenCommands = new Set<string>();
  const suggestions: string[] = [];

  for (const job of [...(jobs ?? [])].sort((left, right) => getTimestamp(right.createdAt) - getTimestamp(left.createdAt))) {
    const command = job.command?.trim();
    if (!command || seenCommands.has(command)) {
      continue;
    }
    seenCommands.add(command);
    suggestions.push(command);
    if (suggestions.length >= limit) {
      break;
    }
  }

  return suggestions;
}
