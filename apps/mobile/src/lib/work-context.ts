import type { ApiJob, ApiTerminalSession } from "./api";

export type MobileSurface = "chat" | "home" | "inbox" | "more" | "projects" | "terminal" | "usage";

export type WorkspaceSelectionRecord = {
  activeJobId: string | null;
  chatSessionId: string | null;
  collapsedChatProjectIds: string[];
  collapsedHomeSectionIds: string[];
  homeSectionsCustomized: boolean;
  projectId: string | null;
  terminalJobId: string | null;
  terminalSessionId: string | null;
  terminalTabSessionIds: string[];
};

type ChatSessionLike = {
  id: string;
  projectId: string | null;
  updatedAt?: string | null;
};

type ProjectLike = {
  id: string;
};

type TerminalSessionLike = Pick<ApiTerminalSession, "id" | "status" | "updatedAt">;

type RouteParams = Record<string, string | null | undefined>;

type TerminalRouteRestoreInput = {
  jobs: ApiJob[] | null | undefined;
  openTerminalSessionIds: string[] | null | undefined;
  params: {
    jobId?: string | null;
    projectId?: string | null;
    terminalSessionId?: string | null;
  };
  terminalSessions: TerminalSessionLike[] | null | undefined;
};

export const emptyWorkspaceSelection: WorkspaceSelectionRecord = {
  activeJobId: null,
  chatSessionId: null,
  collapsedChatProjectIds: [],
  collapsedHomeSectionIds: [],
  homeSectionsCustomized: false,
  projectId: null,
  terminalJobId: null,
  terminalSessionId: null,
  terminalTabSessionIds: [],
};

function sortSessionsByUpdatedAt(chatSessions: ChatSessionLike[]) {
  return [...chatSessions].sort((left, right) => {
    const leftTime = left.updatedAt ? new Date(left.updatedAt).getTime() : 0;
    const rightTime = right.updatedAt ? new Date(right.updatedAt).getTime() : 0;
    return rightTime - leftTime;
  });
}

function sortTerminalSessionsByUpdatedAt(terminalSessions: TerminalSessionLike[]) {
  return [...terminalSessions].sort((left, right) => {
    const leftTime = left.updatedAt ? new Date(left.updatedAt).getTime() : 0;
    const rightTime = right.updatedAt ? new Date(right.updatedAt).getTime() : 0;
    return rightTime - leftTime;
  });
}

function isTerminalJobStatus(status: string | null | undefined) {
  return (
    status === "succeeded" ||
    status === "failed" ||
    status === "canceled" ||
    status === "timed_out" ||
    status === "blocked_by_policy"
  );
}

function normalizeHref(href: string): string | null {
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return null;
  }

  const url = new URL(trimmed.startsWith("/") ? trimmed : `/${trimmed}`, "https://flaude.local");

  if (url.pathname === "/(tabs)/runs") {
    url.pathname = "/(tabs)/terminal";
  }

  if (url.pathname === "/runs") {
    url.pathname = "/terminal";
  }

  return `${url.pathname}${url.search}`;
}

function normalizeRouteParamValue(value: string | null | undefined) {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function resolveSelectedProjectId(
  projects: ProjectLike[] | null | undefined,
  preferredProjectId: string | null | undefined,
) {
  const entries = projects ?? [];
  if (!entries.length) {
    return null;
  }

  if (preferredProjectId && entries.some((project) => project.id === preferredProjectId)) {
    return preferredProjectId;
  }

  return entries[0]?.id ?? null;
}

export function resolveSelectedChatSessionId(
  chatSessions: ChatSessionLike[] | null | undefined,
  preferredChatSessionId: string | null | undefined,
  projectId: string | null | undefined,
) {
  const sortedSessions = sortSessionsByUpdatedAt(chatSessions ?? []);
  if (!sortedSessions.length) {
    return null;
  }

  const projectSessions = projectId
    ? sortedSessions.filter((chatSession) => chatSession.projectId === projectId)
    : sortedSessions;
  const candidates = projectSessions.length ? projectSessions : projectId ? [] : sortedSessions;

  if (!candidates.length) {
    return null;
  }

  if (
    preferredChatSessionId &&
    candidates.some((chatSession) => chatSession.id === preferredChatSessionId)
  ) {
    return preferredChatSessionId;
  }

  return candidates[0]?.id ?? null;
}

export function resolveSelectedTerminalJobId(
  jobs: ApiJob[] | null | undefined,
  preferredJobId: string | null | undefined,
) {
  const entries = jobs ?? [];
  if (!entries.length) {
    return null;
  }

  if (preferredJobId && entries.some((job) => job.id === preferredJobId)) {
    return preferredJobId;
  }

  return entries.find((job) => !isTerminalJobStatus(job.status))?.id ?? entries[0]?.id ?? null;
}

export function resolveSelectedTerminalSessionId(
  terminalSessions: TerminalSessionLike[] | null | undefined,
  preferredTerminalSessionId: string | null | undefined,
) {
  const entries = sortTerminalSessionsByUpdatedAt(
    (terminalSessions ?? []).filter((terminalSession) => terminalSession.status !== "archived"),
  );
  if (!entries.length) {
    return null;
  }

  if (
    preferredTerminalSessionId &&
    entries.some((terminalSession) => terminalSession.id === preferredTerminalSessionId)
  ) {
    return preferredTerminalSessionId;
  }

  return entries[0]?.id ?? null;
}

export function resolveOpenTerminalSessionIds(
  terminalSessions: TerminalSessionLike[] | null | undefined,
  openTerminalSessionIds: string[] | null | undefined,
  selectedTerminalSessionId: string | null | undefined,
) {
  const availableIds = new Set(
    (terminalSessions ?? [])
      .filter((terminalSession) => terminalSession.status !== "archived")
      .map((terminalSession) => terminalSession.id),
  );
  const normalizedOpenIds = (openTerminalSessionIds ?? []).filter((sessionId) =>
    availableIds.has(sessionId),
  );
  if (
    selectedTerminalSessionId &&
    availableIds.has(selectedTerminalSessionId) &&
    !normalizedOpenIds.includes(selectedTerminalSessionId)
  ) {
    normalizedOpenIds.unshift(selectedTerminalSessionId);
  }
  return normalizedOpenIds;
}

export function resolveTerminalRouteRestore(input: TerminalRouteRestoreInput) {
  const projectId = normalizeRouteParamValue(input.params.projectId);
  const routeJobId = normalizeRouteParamValue(input.params.jobId);
  const routeTerminalSessionId = normalizeRouteParamValue(input.params.terminalSessionId);
  const matchingJob = routeJobId
    ? (input.jobs ?? []).find((job) => job.id === routeJobId) ?? null
    : null;
  const terminalSessionId = matchingJob?.terminalSessionId ?? routeTerminalSessionId;
  const seededOpenIds = Array.from(
    new Set(
      [
        ...(terminalSessionId ? [terminalSessionId] : []),
        ...(input.openTerminalSessionIds ?? []),
      ].filter(Boolean),
    ),
  );
  const openTerminalSessionIds = terminalSessionId
    ? input.terminalSessions?.length
      ? resolveOpenTerminalSessionIds(
          input.terminalSessions,
          seededOpenIds,
          terminalSessionId,
        )
      : seededOpenIds
    : resolveOpenTerminalSessionIds(input.terminalSessions, input.openTerminalSessionIds, null);

  return {
    openTerminalSessionIds,
    projectId,
    terminalJobId: matchingJob?.id ?? null,
    terminalSessionId,
  };
}

export function getProjectIdForChatSession(
  chatSessions: ChatSessionLike[] | null | undefined,
  chatSessionId: string | null | undefined,
) {
  if (!chatSessionId) {
    return null;
  }

  return (
    (chatSessions ?? []).find((chatSession) => chatSession.id === chatSessionId)?.projectId ?? null
  );
}

export function resolveCanonicalHref(href: string): string | null {
  return normalizeHref(href);
}

export function resolveSurfaceFromHref(href: string | null | undefined): MobileSurface | null {
  if (!href) {
    return null;
  }

  const normalizedHref = normalizeHref(href);
  if (!normalizedHref) {
    return null;
  }

  const url = new URL(normalizedHref, "https://flaude.local");
  const pathname = url.pathname;

  if (pathname === "/(tabs)" || pathname === "/(tabs)/index" || pathname === "/") {
    return "home";
  }
  if (pathname === "/(tabs)/chat") {
    return "chat";
  }
  if (pathname === "/(tabs)/terminal" || pathname === "/terminal") {
    return "terminal";
  }
  if (pathname === "/(tabs)/projects" || pathname.startsWith("/project/")) {
    return "projects";
  }
  if (pathname === "/(tabs)/usage") {
    return "usage";
  }
  if (pathname === "/(tabs)/more") {
    return "more";
  }
  if (pathname === "/(tabs)/inbox") {
    return "inbox";
  }

  return null;
}

export function buildSurfaceHref(surface: MobileSurface, params: RouteParams = {}): string {
  const pathname: string = {
    chat: "/(tabs)/chat",
    home: "/(tabs)",
    inbox: "/(tabs)/inbox",
    more: "/(tabs)/more",
    projects: "/(tabs)/projects",
    terminal: "/(tabs)/terminal",
    usage: "/(tabs)/usage",
  }[surface];

  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string" && value.trim().length > 0) {
      query.set(key, value.trim());
    }
  }

  return query.size > 0 ? `${pathname}?${query.toString()}` : pathname;
}

export function buildRestorableSurfaceHref(
  surface: MobileSurface,
  params: RouteParams = {},
  workspaceContext: { projectId?: string | null } = {},
): string {
  const nextParams = { ...params };

  if (
    workspaceContext.projectId &&
    (surface === "chat" || surface === "terminal") &&
    typeof nextParams.projectId !== "string"
  ) {
    nextParams.projectId = workspaceContext.projectId;
  }

  return buildSurfaceHref(surface, nextParams);
}

export function createWorkspaceSelectionRecord(
  overrides: Partial<WorkspaceSelectionRecord> = {},
): WorkspaceSelectionRecord {
  return {
    ...emptyWorkspaceSelection,
    ...overrides,
    collapsedChatProjectIds:
      overrides.collapsedChatProjectIds ?? emptyWorkspaceSelection.collapsedChatProjectIds,
    collapsedHomeSectionIds:
      overrides.collapsedHomeSectionIds ?? emptyWorkspaceSelection.collapsedHomeSectionIds,
    homeSectionsCustomized:
      overrides.homeSectionsCustomized ?? emptyWorkspaceSelection.homeSectionsCustomized,
    terminalTabSessionIds:
      overrides.terminalTabSessionIds ?? emptyWorkspaceSelection.terminalTabSessionIds,
  };
}
