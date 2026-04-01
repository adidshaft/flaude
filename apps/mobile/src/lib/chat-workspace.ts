import type {
  ApiChatSessionSummary,
  ApiJob,
  ApiProjectSummary,
  ApiTerminalSession,
} from "./api";

export const workspaceThreadGroupId = "__workspace__";

export type LinkedTerminalJumpTarget =
  | {
      activeCount: 0;
      kind: "none";
      session: null;
      sessionCount: 0;
    }
  | {
      activeCount: number;
      kind: "single";
      session: ApiTerminalSession;
      sessionCount: 1;
    }
  | {
      activeCount: number;
      kind: "multiple";
      session: ApiTerminalSession;
      sessionCount: number;
    };

export type ProjectThreadGroup = ReturnType<typeof buildProjectThreadGroups>[number];

function getTimestamp(value: string | null | undefined) {
  if (!value) {
    return 0;
  }

  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
}

export function toggleCollapsedGroup(collapsedGroupIds: string[], groupId: string) {
  return collapsedGroupIds.includes(groupId)
    ? collapsedGroupIds.filter((candidate) => candidate !== groupId)
    : [...collapsedGroupIds, groupId];
}

export function buildProjectThreadGroups(
  projects: ApiProjectSummary[] | null | undefined,
  chatSessions: ApiChatSessionSummary[] | null | undefined,
) {
  const sortedThreads = [...(chatSessions ?? [])].sort(
    (left, right) => getTimestamp(right.updatedAt) - getTimestamp(left.updatedAt),
  );
  const groups = [
    ...(projects ?? []).map((project) => ({
      groupId: project.id,
      projectId: project.id,
      projectName: project.name,
      threads: sortedThreads.filter((chatSession) => chatSession.projectId === project.id),
    })),
    {
      groupId: workspaceThreadGroupId,
      projectId: null,
      projectName: "Workspace threads",
      threads: sortedThreads.filter((chatSession) => !chatSession.projectId),
    },
  ];

  return groups
    .filter((group) => group.threads.length > 0)
    .map((group) => ({
      ...group,
      latestUpdatedAt: group.threads[0]?.updatedAt ?? null,
    }))
    .sort((left, right) => getTimestamp(right.latestUpdatedAt) - getTimestamp(left.latestUpdatedAt));
}

export function getLinkedTerminalSessionsForChat(
  chatSessionId: string | null | undefined,
  jobs: ApiJob[] | null | undefined,
  terminalSessions: ApiTerminalSession[] | null | undefined,
) {
  if (!chatSessionId) {
    return [];
  }

  const terminalSessionIds = [
    ...new Set(
      (jobs ?? [])
        .filter((job) => job.chatSessionId === chatSessionId && job.terminalSessionId)
        .map((job) => job.terminalSessionId as string),
    ),
  ];
  const terminalSessionsById = new Map(
    (terminalSessions ?? []).map((terminalSession) => [terminalSession.id, terminalSession]),
  );

  return terminalSessionIds
    .map((terminalSessionId) => terminalSessionsById.get(terminalSessionId))
    .filter((terminalSession): terminalSession is ApiTerminalSession => Boolean(terminalSession))
    .sort((left, right) => getTimestamp(right.updatedAt) - getTimestamp(left.updatedAt));
}

export function resolveLinkedTerminalJumpTarget(
  terminalSessions: ApiTerminalSession[] | null | undefined,
): LinkedTerminalJumpTarget {
  const sessions = [...(terminalSessions ?? [])].sort((left, right) => getTimestamp(right.updatedAt) - getTimestamp(left.updatedAt));
  if (!sessions.length) {
    return {
      activeCount: 0,
      kind: "none",
      session: null,
      sessionCount: 0,
    };
  }

  const preferredSession = sessions.find((terminalSession) => terminalSession.status === "running") ?? sessions[0];
  const activeCount = sessions.filter((terminalSession) => terminalSession.status === "running").length;

  if (sessions.length === 1) {
    return {
      activeCount,
      kind: "single",
      session: preferredSession,
      sessionCount: 1,
    };
  }

  return {
    activeCount,
    kind: "multiple",
    session: preferredSession,
    sessionCount: sessions.length,
  };
}

export function getRecentDeploymentsForProject(
  projectId: string | null | undefined,
  jobs: ApiJob[] | null | undefined,
) {
  if (!projectId) {
    return [];
  }

  return [...(jobs ?? [])]
    .filter((job) => job.projectId === projectId && (job.type === "build" || job.type === "deploy"))
    .sort((left, right) => getTimestamp(right.createdAt) - getTimestamp(left.createdAt))
    .slice(0, 4);
}

export function filterProjectThreadGroups(
  groups: ProjectThreadGroup[] | null | undefined,
  query: string,
) {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) {
    return groups ?? [];
  }

  return (groups ?? [])
    .map((group) => {
      const projectMatches = group.projectName.toLowerCase().includes(normalizedQuery);
      const threads = group.threads.filter((thread) => {
        const haystacks = [thread.title, thread.modelId, thread.providerId]
          .filter((value): value is string => Boolean(value))
          .map((value) => value.toLowerCase());
        return projectMatches || haystacks.some((value) => value.includes(normalizedQuery));
      });

      return {
        ...group,
        threads,
      };
    })
    .filter((group) => group.threads.length > 0);
}

export function buildPrimaryThreadShortlist(
  groups: ProjectThreadGroup[] | null | undefined,
  selectedChatSessionId: string | null | undefined,
  limit = 4,
) {
  const allThreads = (groups ?? []).flatMap((group) =>
    group.threads.map((thread) => ({
      groupId: group.groupId,
      projectName: group.projectName,
      thread,
    })),
  );

  const sorted = [...allThreads].sort((left, right) => getTimestamp(right.thread.updatedAt) - getTimestamp(left.thread.updatedAt));
  const current = selectedChatSessionId
    ? sorted.find((entry) => entry.thread.id === selectedChatSessionId)
    : null;
  const remaining = sorted.filter((entry) => entry.thread.id !== selectedChatSessionId);
  return [...(current ? [current] : []), ...remaining].slice(0, limit);
}
