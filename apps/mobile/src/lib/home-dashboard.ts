import type {
  ApiChatSessionSummary,
  ApiJob,
  ApiProjectSummary,
  ApiTerminalSession,
  ApiWorkspaceOverview,
} from "./api";
import { buildProjectActivityPosture, getProjectJobs } from "./project";

export type HomeSectionId = "attention" | "cli" | "completed_24h" | "last_24h" | "projects" | "threads";

const activeJobStatuses = new Set(["awaiting_input", "canceling", "queued", "running"]);
const failedJobStatuses = new Set(["blocked_by_policy", "canceled", "failed", "timed_out"]);
const finishedJobStatuses = new Set(["blocked_by_policy", "canceled", "failed", "succeeded", "timed_out"]);

function getIsoTime(value: string | null | undefined) {
  if (!value) {
    return 0;
  }

  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function getNewestActivityAt(entry: {
  createdAt?: string | null;
  lastCommandAt?: string | null;
  updatedAt?: string | null;
}) {
  return Math.max(
    getIsoTime(entry.lastCommandAt),
    getIsoTime(entry.updatedAt),
    getIsoTime(entry.createdAt),
  );
}

function sortByNewest<T extends { createdAt?: string | null; lastCommandAt?: string | null; updatedAt?: string | null }>(
  entries: T[],
) {
  return [...entries].sort((left, right) => getNewestActivityAt(right) - getNewestActivityAt(left));
}

function isRecent(iso: string, now: Date, windowMs: number) {
  const delta = now.getTime() - getIsoTime(iso);
  return delta >= 0 && delta <= windowMs;
}

function isDeploymentLike(job: ApiJob) {
  return job.type === "build" || job.type === "deploy";
}

function getProjectLatestActivityAt(
  project: ApiProjectSummary,
  chatSessions: ApiChatSessionSummary[],
  jobs: ApiJob[],
  terminalSessions: ApiTerminalSession[],
) {
  const latestChat = Math.max(
    0,
    ...chatSessions
      .filter((chatSession) => chatSession.projectId === project.id)
      .map((chatSession) => getIsoTime(chatSession.updatedAt)),
  );
  const latestJob = Math.max(
    0,
    ...jobs
      .filter((job) => job.projectId === project.id)
      .map((job) => Math.max(getIsoTime(job.updatedAt), getIsoTime(job.createdAt))),
  );
  const latestTerminal = Math.max(
    0,
    ...terminalSessions
      .filter((terminalSession) => terminalSession.projectId === project.id)
      .map((terminalSession) =>
        Math.max(getIsoTime(terminalSession.lastCommandAt), getIsoTime(terminalSession.updatedAt)),
      ),
  );

  return Math.max(latestChat, latestJob, latestTerminal, getIsoTime(project.createdAt));
}

export function buildHomeSnapshot(overview: ApiWorkspaceOverview | null | undefined, now = new Date()) {
  const jobs = sortByNewest(overview?.jobs ?? []);
  const chatSessions = sortByNewest(overview?.chatSessions ?? []);
  const terminalSessions = sortByNewest(
    (overview?.terminalSessions ?? []).filter((terminalSession) => terminalSession.status !== "archived"),
  );
  const completedLast24h = jobs.filter(
    (job) => finishedJobStatuses.has(job.status) && isRecent(job.createdAt, now, 24 * 60 * 60 * 1000),
  );
  const activeJobs = jobs.filter((job) => activeJobStatuses.has(job.status));
  const failedJobs = jobs.filter((job) => failedJobStatuses.has(job.status));
  const blockedJobs = jobs.filter((job) => job.status === "blocked_by_policy");
  const queuedJobs = jobs.filter((job) => job.status === "queued");
  const deploymentJobs = jobs.filter(isDeploymentLike);
  const activeTerminalSessions = terminalSessions.filter((terminalSession) => terminalSession.status === "running");
  const projects = [...(overview?.projects ?? [])]
    .map((project) => ({
      activityAt: getProjectLatestActivityAt(project, chatSessions, jobs, terminalSessions),
      posture: buildProjectActivityPosture(project, getProjectJobs(jobs, project.id)),
      project,
    }))
    .sort((left, right) => right.activityAt - left.activityAt);

  return {
    activeChatSessions: chatSessions.slice(0, 6),
    activeJobs,
    activeTerminalSessions,
    alerts: overview?.notifications ?? [],
    blockedJobs,
    completedLast24h,
    counts: {
      activeChats: chatSessions.length,
      activeJobs: activeJobs.length,
      activeTerminals: activeTerminalSessions.length,
      alerts: overview?.notifications.length ?? 0,
      blocked: blockedJobs.length,
      completedLast24h: completedLast24h.length,
      failed: failedJobs.length,
      queued: queuedJobs.length,
    },
    failedJobs,
    queuedJobs,
    recentDeploymentJobs: deploymentJobs.slice(0, 6),
    recentProjects: projects.slice(0, 6),
    recentTerminalSessions: terminalSessions.slice(0, 6),
  };
}

export function getDefaultCollapsedHomeSectionIds(snapshot: ReturnType<typeof buildHomeSnapshot>) {
  const collapsed = new Set<HomeSectionId>(["last_24h", "projects"]);

  const hasAttention =
    snapshot.blockedJobs.length > 0 ||
    snapshot.failedJobs.length > 0 ||
    snapshot.queuedJobs.length > 0 ||
    snapshot.alerts.length > 0;
  const hasCliWork =
    snapshot.activeTerminalSessions.length > 0 ||
    snapshot.recentDeploymentJobs.length > 0 ||
    snapshot.recentTerminalSessions.length > 0;
  const hasChatWork = snapshot.activeChatSessions.length > 0;

  if (!hasAttention) {
    collapsed.add("attention");
  }
  if (!hasCliWork) {
    collapsed.add("cli");
  }
  if (!hasChatWork || hasCliWork) {
    collapsed.add("threads");
  }
  if (snapshot.completedLast24h.length === 0) {
    collapsed.add("last_24h");
  }
  if (snapshot.recentProjects.length === 0) {
    collapsed.add("projects");
  }

  return [...collapsed];
}
