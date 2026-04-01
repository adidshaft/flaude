import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import {
  ActionButton,
  Card,
  Field,
  Heading,
  InlineRow,
  MetricCard,
  MetricGrid,
  Muted,
  NoticeCard,
  Pill,
  ScreenList,
  SectionTitle,
} from "../../src/components/primitives";
import { ProjectScopeCard } from "../../src/components/project-scope-card";
import { ContextSelectorModal, WorkContextCard } from "../../src/components/work-context";
import { api, type ApiProjectSummary } from "../../src/lib/api";
import { formatCompactNumber, formatRelativeTime } from "../../src/lib/dashboard";
import { getProjectSurfaceSummary } from "../../src/lib/project-capabilities";
import {
  buildProjectLocationModel,
  getProjectActionLabel,
  getProjectPreviewState,
  getProjectRelatedJobs,
} from "../../src/lib/project-detail";
import { filterProjects } from "../../src/lib/project";
import { useScreenActive } from "../../src/lib/use-screen-active";
import { buildRestorableSurfaceHref, resolveSelectedProjectId } from "../../src/lib/work-context";
import { getWorkspaceSelection, useWorkContextStore } from "../../src/state/work-context";
import { useSessionStore } from "../../src/state/session";
import { getEmptySurfacePrompt, getWorkspaceAccessBanner } from "../../src/lib/access-states";

export default function ProjectsScreen() {
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const screenActive = useScreenActive("projects");
  const [showProjectSelector, setShowProjectSelector] = useState(false);
  const [projectSearchQuery, setProjectSearchQuery] = useState("");
  const selectedProjectId = useWorkContextStore((state) =>
    getWorkspaceSelection(state.selectionsByWorkspace, workspaceId).projectId,
  );
  const setProjectId = useWorkContextStore((state) => state.setProjectId);

  const overviewQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => api.fetchOverview(workspaceId!),
    queryKey: ["overview", workspaceId],
    staleTime: 30_000,
  });
  const jobsQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => api.fetchJobs(workspaceId!, { limit: 25 }),
    queryKey: ["jobs", workspaceId, "projects"],
    staleTime: 15_000,
  });

  useEffect(() => {
    if (!workspaceId) {
      return;
    }

    const nextProjectId = resolveSelectedProjectId(overviewQuery.data?.projects, selectedProjectId);
    if (nextProjectId !== selectedProjectId) {
      setProjectId(workspaceId, nextProjectId);
    }
  }, [overviewQuery.data?.projects, selectedProjectId, setProjectId, workspaceId]);

  const selectedProject =
    overviewQuery.data?.projects.find((project) => project.id === selectedProjectId) ??
    overviewQuery.data?.projects[0] ??
    null;
  const accessBanner = getWorkspaceAccessBanner({
    planId: overviewQuery.data?.workspace.planId ?? null,
    status: overviewQuery.data?.workspace.status ?? null,
  });
  const previewReadyCount = overviewQuery.data?.projects.filter((project) => Boolean(project.previewUrl)).length ?? 0;
  const buildLikeJobs = (jobsQuery.data?.jobs ?? []).filter((job) => job.type === "build" || job.type === "deploy");
  const activeProjectJobs = buildLikeJobs.filter(
    (job) => !["blocked_by_policy", "canceled", "failed", "succeeded", "timed_out"].includes(job.status),
  );
  const projectOptions = (overviewQuery.data?.projects ?? []).map((project) => {
    const relatedJobs = getProjectRelatedJobs(project.id, jobsQuery.data?.jobs ?? []);
    const previewState = getProjectPreviewState(project, relatedJobs);
    const projectSummary = getProjectSurfaceSummary(project);

    return {
      detail: previewState.detail,
      id: project.id,
      label: projectSummary.typeLabel,
      labelTone: projectSummary.typeTone,
      meta: relatedJobs[0] ? `updated ${formatRelativeTime(relatedJobs[0].createdAt)}` : "no recent jobs",
      title: project.name,
    } as const;
  });
  const listData = overviewQuery.data?.projects ?? [];
  const filteredProjects = useMemo(
    () => filterProjects(listData, projectSearchQuery),
    [listData, projectSearchQuery],
  );
  const selectedProjectSummary = selectedProject ? getProjectSurfaceSummary(selectedProject) : null;
  const selectedProjectLocation = buildProjectLocationModel({
    projectName: selectedProject?.name,
    selectedPath: null,
  });

  return (
    <>
      <ScreenList<ApiProjectSummary>
        data={filteredProjects}
        keyExtractor={(project) => project.id}
        ListEmptyComponent={
          !overviewQuery.isLoading ? (
            <Card>
              <Heading level={3}>
                {projectSearchQuery.trim().length > 0 ? "No matching projects" : getEmptySurfacePrompt("projects").title}
              </Heading>
              <Muted>
                {projectSearchQuery.trim().length > 0
                  ? "Try a shorter project name or type filter."
                  : getEmptySurfacePrompt("projects").detail}
              </Muted>
              {projectSearchQuery.trim().length > 0 ? null : (
                <InlineRow>
                  <ActionButton onPress={() => router.push("/(tabs)/chat")} size="compact" tone="primary">
                    {getEmptySurfacePrompt("projects").actionLabel}
                  </ActionButton>
                  <ActionButton onPress={() => router.push("/(tabs)/more")} size="compact" tone="secondary">
                    {getEmptySurfacePrompt("projects").secondaryActionLabel}
                  </ActionButton>
                </InlineRow>
              )}
            </Card>
          ) : null
        }
        ListHeaderComponent={
          <>
            <SectionTitle
              eyebrow="Projects"
              title="Workbench"
              detail="Projects are now a first-class mobile surface instead of a hidden modal lane, so files, preview posture, and next actions stay easier to reach."
            />

            {!workspaceId ? (
              <NoticeCard title="Workspace unavailable" tone="warning">
                Pick a workspace before browsing project files, previews, or build history.
              </NoticeCard>
            ) : null}
            {overviewQuery.isLoading ? (
              <NoticeCard title="Loading projects" tone="primary">
                Pulling the active workspace project list, preview posture, and latest related jobs.
              </NoticeCard>
            ) : null}
            {accessBanner ? (
              <NoticeCard
                action={
                  <ActionButton onPress={() => router.push("/(tabs)/more")} size="compact" tone="secondary">
                    {accessBanner.actionLabel}
                  </ActionButton>
                }
                title={accessBanner.title}
                tone={accessBanner.tone}
              >
                {accessBanner.detail}
              </NoticeCard>
            ) : null}
            {overviewQuery.error instanceof Error ? (
              <NoticeCard
                action={
                  <ActionButton onPress={() => void overviewQuery.refetch()} size="compact" tone="secondary">
                    Retry projects
                  </ActionButton>
                }
                title="Projects unavailable"
                tone="danger"
              >
                {overviewQuery.error.message}
              </NoticeCard>
            ) : null}

            <WorkContextCard
              actions={
                <>
                  <ActionButton
                    onPress={() =>
                      selectedProject
                        ? router.push(`/project/${encodeURIComponent(selectedProject.id)}`)
                        : undefined
                    }
                    size="compact"
                    tone="primary"
                  >
                    Open project
                  </ActionButton>
                  <ActionButton
                    onPress={() =>
                      router.push(
                        buildRestorableSurfaceHref(
                          "chat",
                          {},
                          { projectId: selectedProject?.id ?? null },
                        ) as Href,
                      )
                    }
                    size="compact"
                    tone="secondary"
                  >
                    Open chat
                  </ActionButton>
                  <ActionButton
                    onPress={() =>
                      router.push(
                        buildRestorableSurfaceHref(
                          "terminal",
                          {},
                          { projectId: selectedProject?.id ?? null },
                        ) as Href,
                      )
                    }
                    size="compact"
                    tone="secondary"
                  >
                    Open terminal
                  </ActionButton>
                </>
              }
              detail="Keep the current workspace, project root, and follow-up scope obvious before you jump into files, chat, or terminal work."
              items={[
                {
                  detail: workspaceId ?? "Sign in or switch workspaces from More.",
                  label: "Workspace",
                  statusLabel: overviewQuery.data?.workspace.status ?? "missing",
                  statusTone: overviewQuery.data?.workspace.status === "active" ? "success" : "warning",
                  value: overviewQuery.data?.workspace.name ?? "No workspace",
                },
                {
                  detail: selectedProject
                    ? selectedProjectSummary?.detail ?? "Project selected"
                    : "Choose a project before you open files or queue work.",
                  label: "Project",
                  onPress: () => setShowProjectSelector(true),
                  statusLabel: selectedProject ? "change" : "pick",
                  statusTone: selectedProject ? "primary" : "warning",
                  value: selectedProject?.name ?? "Select project",
                },
              ]}
              title="Current context"
            />

            {selectedProject ? (
              <ProjectScopeCard
                model={selectedProjectLocation}
                showSelectedPath={false}
                title="Selected project scope"
              />
            ) : null}

            <Card compact variant="subtle">
              <Heading level={3}>Find a project</Heading>
              <Muted>
                Search by project name or type so switching workspaces on a phone feels less like hunting through a long list.
              </Muted>
              <Field
                autoCapitalize="none"
                autoCorrect={false}
                onChangeText={setProjectSearchQuery}
                placeholder="Search projects"
                returnKeyType="search"
                value={projectSearchQuery}
              />
              <Muted>
                Showing {formatCompactNumber(filteredProjects.length)} of {formatCompactNumber(listData.length)} projects.
              </Muted>
            </Card>

            <Card compact variant="subtle">
              <MetricGrid>
                <MetricCard label="Projects" tone="primary" value={formatCompactNumber(listData.length)} />
                <MetricCard
                  label="Preview ready"
                  tone={previewReadyCount > 0 ? "success" : "neutral"}
                  value={formatCompactNumber(previewReadyCount)}
                />
                <MetricCard
                  label="Builds live"
                  tone={activeProjectJobs.length > 0 ? "warning" : "neutral"}
                  value={formatCompactNumber(activeProjectJobs.length)}
                />
              </MetricGrid>
            </Card>
          </>
        }
        renderItem={({ item: project }) => {
          const relatedJobs = getProjectRelatedJobs(project.id, jobsQuery.data?.jobs ?? []);
          const previewState = getProjectPreviewState(project, relatedJobs);
          const latestJob = relatedJobs[0] ?? null;
          const projectSummary = getProjectSurfaceSummary(project);

          return (
            <Card dense variant={project.id === selectedProject?.id ? "raised" : "muted"}>
              <InlineRow>
                <Pill tone={previewState.tone}>{previewState.label}</Pill>
                <Pill tone={projectSummary.typeTone}>{projectSummary.typeLabel}</Pill>
                {project.id === selectedProject?.id ? <Pill tone="primary">current</Pill> : null}
              </InlineRow>
              <Heading level={3}>{project.name}</Heading>
              <Muted>{previewState.detail}</Muted>
              <Muted>
                {latestJob
                  ? `Latest job: ${latestJob.type.replaceAll("_", " ")} · ${latestJob.status.replaceAll("_", " ")} · ${formatRelativeTime(latestJob.createdAt)}`
                  : `Created ${formatRelativeTime(project.createdAt)}`}
              </Muted>
              <InlineRow>
                <ActionButton
                  onPress={() => {
                    if (!workspaceId) {
                      return;
                    }
                    setProjectId(workspaceId, project.id);
                  }}
                  size="compact"
                  tone={project.id === selectedProject?.id ? "primary" : "secondary"}
                >
                  {project.id === selectedProject?.id ? "Selected" : "Select"}
                </ActionButton>
                <ActionButton
                  onPress={() => router.push(`/project/${encodeURIComponent(project.id)}`)}
                  size="compact"
                  tone="secondary"
                >
                  Open files
                </ActionButton>
                <ActionButton
                  onPress={() =>
                    router.push({
                      params: { projectId: project.id },
                      pathname: "/(tabs)/chat",
                    })
                  }
                  size="compact"
                  tone="secondary"
                >
                  Chat here
                </ActionButton>
              </InlineRow>
              <Muted>
                {getProjectActionLabel("build", relatedJobs, project.type)} · {getProjectActionLabel("deploy", relatedJobs, project.type)}
              </Muted>
            </Card>
          );
        }}
      />

      <ContextSelectorModal
        detail="Use the same mobile selector vocabulary here that chat and terminal now use for project context."
        emptyDetail="Projects appear here once the workspace has at least one durable project record."
        onClose={() => setShowProjectSelector(false)}
        onSelect={(projectId) => {
          if (!workspaceId) {
            return;
          }
          setProjectId(workspaceId, projectId);
          setShowProjectSelector(false);
        }}
        options={projectOptions}
        selectedId={selectedProject?.id ?? null}
        title="Choose project"
        visible={showProjectSelector}
      />
    </>
  );
}
