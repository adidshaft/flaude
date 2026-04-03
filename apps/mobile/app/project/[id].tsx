import { useEffect, useMemo, useState } from "react";
import { router, type Href, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Keyboard, Linking, Pressable, Text, TouchableWithoutFeedback, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import {
  ActionButton,
  BottomDock,
  Card,
  Field,
  Heading,
  InlineRow,
  ListRow,
  Muted,
  NoticeCard,
  Pill,
  Screen,
  SectionTitle,
  useThemeStyles,
} from "../../src/components/primitives";
import { ProjectScopeCard } from "../../src/components/project-scope-card";
import { WorkContextCard } from "../../src/components/work-context";
import { api, type RequestError } from "../../src/lib/api";
import { formatRelativeTime } from "../../src/lib/dashboard";
import { draftStore } from "../../src/lib/drafts";
import { getProjectArtifactSupport, getProjectSurfaceSummary } from "../../src/lib/project-capabilities";
import { retryIntentStore } from "../../src/lib/retry-intents";
import { trackActivationCheckpoint } from "../../src/lib/activation-events";
import {
  addRecentProjectPath,
  buildProjectLocationModel,
  buildProjectTreeRows,
  filterProjectFiles,
  getProjectActionLabel,
  getProjectFileVisual,
  getProjectPreviewState,
  getProjectQuickAccessPaths,
  getProjectRelatedJobs,
  normalizeProjectRecentPaths,
  pruneProjectFileDrafts,
  resolveProjectEditorContent,
  summarizeProjectFileMetadata,
  updateProjectFileDrafts,
} from "../../src/lib/project-detail";
import { getFreshnessState, getSurfaceErrorSummary } from "../../src/lib/surface-feedback";
import { useScreenActive } from "../../src/lib/use-screen-active";
import { buildRestorableSurfaceHref } from "../../src/lib/work-context";
import { useSessionStore } from "../../src/state/session";
import { useWorkContextStore } from "../../src/state/work-context";

const draftPersistDelayMs = 350;

function stringArraysEqual(left: string[], right: string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function fileDraftsEqual(left: Record<string, string>, right: Record<string, string>) {
  const leftEntries = Object.entries(left).sort(([leftPath], [rightPath]) => leftPath.localeCompare(rightPath));
  const rightEntries = Object.entries(right).sort(([leftPath], [rightPath]) => leftPath.localeCompare(rightPath));
  return (
    leftEntries.length === rightEntries.length &&
    leftEntries.every(
      ([path, value], index) =>
        path === rightEntries[index]?.[0] && value === rightEntries[index]?.[1],
    )
  );
}

function getProjectActionMessage(error: unknown) {
  if ((error as RequestError | undefined)?.code === "step_up_required") {
    return "Deploy requires fresh step-up auth. Open More, then Workspace access and unlock, refresh the unlock window with your password, and try deploy again.";
  }

  if ((error as RequestError | undefined)?.code === "project_type_unsupported") {
    const requestError = error as RequestError;
    const action = requestError.details?.action === "deploy" ? "deploy artifacts" : "build artifacts";
    const projectType = typeof requestError.details?.projectType === "string" ? requestError.details.projectType : "this";
    if (projectType === "cloud-service") {
      return `Cloud service projects can package source snapshots from mobile, but this specific ${action} request is not supported by the current backend posture.`;
    }
    if (projectType === "mobile-app") {
      return `Mobile app projects keep files, chat, and terminal context on mobile, but ${action} are not available from this flow yet.`;
    }
    return `This project type does not support ${action} from the current mobile artifact pipeline yet.`;
  }

  return error instanceof Error ? error.message : "That action could not be completed right now.";
}

export default function ProjectDetailScreen() {
  const { tokens } = useThemeStyles();
  const params = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const screenActive = useScreenActive("project");
  const setProjectId = useWorkContextStore((state) => state.setProjectId);
  const [busyAction, setBusyAction] = useState<"build" | "deploy" | "preview" | "save" | null>(null);
  const [lane, setLane] = useState<"editor" | "files">("files");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [fileSearchQuery, setFileSearchQuery] = useState("");
  const [localFileDrafts, setLocalFileDrafts] = useState<Record<string, string>>({});
  const [projectDraftRestored, setProjectDraftRestored] = useState(false);
  const [recentPaths, setRecentPaths] = useState<string[]>([]);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [draftContent, setDraftContent] = useState("");

  const projectQuery = useQuery({
    enabled: screenActive && Boolean(params.id),
    queryFn: () => api.fetchProject(params.id),
    queryKey: ["project", params.id],
    staleTime: 30_000,
  });
  const jobsQuery = useQuery({
    enabled: screenActive && Boolean(workspaceId),
    queryFn: () => api.fetchJobs(workspaceId!, { limit: 12 }),
    queryKey: ["jobs", workspaceId],
    staleTime: 30_000,
  });
  const selectedPathForQuery =
    selectedPath && projectQuery.data?.files.some((file) => file.path === selectedPath)
      ? selectedPath
      : null;
  const fileQuery = useQuery({
    enabled: screenActive && Boolean(params.id && selectedPathForQuery),
    queryFn: () => api.fetchProjectFile(params.id, selectedPathForQuery!),
    queryKey: ["project-file", params.id, selectedPathForQuery],
    staleTime: 30_000,
  });

  useEffect(() => {
    let cancelled = false;

    setSelectedPath(null);
    setDraftContent("");
    setLocalFileDrafts({});
    setRecentPaths([]);
    setFileSearchQuery("");
    setProjectDraftRestored(false);

    if (!workspaceId || !params.id) {
      setProjectDraftRestored(true);
      return () => {
        cancelled = true;
      };
    }

    void draftStore.readProjectDraft(workspaceId, params.id).then((storedDraft) => {
      if (cancelled) {
        return;
      }

      setLocalFileDrafts(storedDraft?.fileDrafts ?? {});
      setRecentPaths(storedDraft?.recentPaths ?? []);
      setSelectedPath(storedDraft?.selectedPath ?? null);
      setProjectDraftRestored(true);
    });

    return () => {
      cancelled = true;
    };
  }, [params.id, workspaceId]);

  useEffect(() => {
    if (workspaceId && params.id) {
      setProjectId(workspaceId, params.id);
    }
  }, [params.id, setProjectId, workspaceId]);

  const availablePaths = useMemo(
    () => projectQuery.data?.files.map((file) => file.path) ?? [],
    [projectQuery.data?.files],
  );

  useEffect(() => {
    const normalizedRecentPaths = normalizeProjectRecentPaths(recentPaths, availablePaths);
    if (!stringArraysEqual(recentPaths, normalizedRecentPaths)) {
      setRecentPaths(normalizedRecentPaths);
      return;
    }

    const prunedDrafts = pruneProjectFileDrafts(localFileDrafts, availablePaths);
    if (!fileDraftsEqual(localFileDrafts, prunedDrafts)) {
      setLocalFileDrafts(prunedDrafts);
      return;
    }

    if (!availablePaths.length) {
      if (selectedPath !== null) {
        setSelectedPath(null);
      }
      return;
    }

    if (selectedPath && availablePaths.includes(selectedPath)) {
      return;
    }

    setSelectedPath(normalizedRecentPaths[0] ?? availablePaths[0] ?? null);
  }, [availablePaths, localFileDrafts, recentPaths, selectedPath]);

  useEffect(() => {
    if (!selectedPath) {
      if (draftContent !== "") {
        setDraftContent("");
      }
      return;
    }

    const nextRecentPaths = addRecentProjectPath(recentPaths, selectedPath, availablePaths);
    if (!stringArraysEqual(recentPaths, nextRecentPaths)) {
      setRecentPaths(nextRecentPaths);
    }
  }, [availablePaths, recentPaths, selectedPath]);

  useEffect(() => {
    const nextDraftContent = resolveProjectEditorContent({
      fileDrafts: localFileDrafts,
      path: selectedPath,
      serverContent: fileQuery.data?.file?.path === selectedPath ? fileQuery.data.file.content : null,
    });

    if (draftContent !== nextDraftContent) {
      setDraftContent(nextDraftContent);
    }
  }, [draftContent, fileQuery.data?.file?.content, fileQuery.data?.file?.path, localFileDrafts, selectedPath]);

  useEffect(() => {
    if (!workspaceId || !params.id || !projectDraftRestored) {
      return;
    }

    const timeout = setTimeout(() => {
      void draftStore.saveProjectDraft(workspaceId, params.id, {
        fileDrafts: localFileDrafts,
        recentPaths,
        selectedPath,
      });
    }, draftPersistDelayMs);

    return () => {
      clearTimeout(timeout);
    };
  }, [localFileDrafts, params.id, projectDraftRestored, recentPaths, selectedPath, workspaceId]);

  const selectedFile =
    projectQuery.data?.files.find((file) => file.path === selectedPath) ?? projectQuery.data?.files[0] ?? null;
  const hasUnsavedChanges = selectedFile ? Object.prototype.hasOwnProperty.call(localFileDrafts, selectedFile.path) : false;
  const previewPath = projectQuery.data?.project.previewUrl ?? null;
  const latestArtifact = projectQuery.data?.artifacts[0] ?? null;
  const relatedJobs = getProjectRelatedJobs(params.id, jobsQuery.data?.jobs ?? []);
  const previewSummary = getProjectPreviewState(projectQuery.data?.project ?? null, relatedJobs);
  const projectSurfaceSummary = getProjectSurfaceSummary(projectQuery.data?.project ?? { previewUrl: null, type: undefined });
  const artifactSupport = getProjectArtifactSupport(projectQuery.data?.project.type);
  const latestProjectJob = relatedJobs[0] ?? null;
  const projectFreshness = getFreshnessState(projectQuery.dataUpdatedAt);
  const fileFreshness = getFreshnessState(fileQuery.dataUpdatedAt);
  const projectErrorSummary = projectQuery.error ? getSurfaceErrorSummary(projectQuery.error) : null;

  useEffect(() => {
    if (!workspaceId || !projectQuery.data?.project) {
      return;
    }

    void trackActivationCheckpoint({
      checkpoint: "project.first_opened",
      detail: `Opened project ${projectQuery.data.project.name}.`,
      surface: "Project",
      workspaceId,
    });
  }, [projectQuery.data?.project, workspaceId]);
  const fileErrorSummary = fileQuery.error ? getSurfaceErrorSummary(fileQuery.error) : null;
  const filteredFiles = useMemo(
    () => filterProjectFiles(projectQuery.data?.files ?? [], fileSearchQuery),
    [fileSearchQuery, projectQuery.data?.files],
  );
  const quickAccessPaths = useMemo(
    () =>
      getProjectQuickAccessPaths({
        availablePaths,
        fileDrafts: localFileDrafts,
        recentPaths,
        selectedPath,
      }),
    [availablePaths, localFileDrafts, recentPaths, selectedPath],
  );
  const quickAccessFiles = useMemo(
    () =>
      quickAccessPaths
        .map((path) => projectQuery.data?.files.find((file) => file.path === path) ?? null)
        .filter((file): file is NonNullable<typeof projectQuery.data>["files"][number] => Boolean(file)),
    [projectQuery.data?.files, quickAccessPaths],
  );
  const selectedFileMetadata = selectedFile
    ? summarizeProjectFileMetadata({
        content: draftContent,
        path: selectedFile.path,
        updatedAt: selectedFile.updatedAt,
      })
    : null;
  const projectLocationModel = buildProjectLocationModel({
    projectName: projectQuery.data?.project.name,
    selectedPath,
  });
  const fileTreeRows = useMemo(
    () => buildProjectTreeRows(filteredFiles),
    [filteredFiles],
  );
  const selectedFileVisual = getProjectFileVisual(selectedFile?.path);

  return (
    <Screen>
      {/* Back navigation — always present so users can escape from deep project routes */}
      <Pressable
        onPress={() => router.back()}
        hitSlop={10}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          opacity: pressed ? 0.6 : 1,
          alignSelf: "flex-start",
          paddingVertical: 4,
          paddingHorizontal: 2,
          marginBottom: 2,
        })}
      >
        <MaterialIcons name="arrow-back" size={18} color={tokens.textMuted} />
        <Text style={{ fontFamily: tokens.fontMonoStrong, fontSize: 12, color: tokens.textMuted }}>Back</Text>
      </Pressable>

      <SectionTitle
        eyebrow="Project"
        title={projectQuery.data?.project.name ?? "Loading project"}
        detail="Files, preview posture, build state, and deploy history stay attached to the project."
      />

      <WorkContextCard
        actions={
          <>
            <ActionButton
              onPress={() =>
                router.push(buildRestorableSurfaceHref("chat", {}, { projectId: params.id }) as Href)
              }
              size="compact"
              tone="secondary"
            >
              Open chat
            </ActionButton>
            <ActionButton
              onPress={() =>
                router.push(buildRestorableSurfaceHref("terminal", {}, { projectId: params.id }) as Href)
              }
              size="compact"
              tone="secondary"
            >
              Open terminal
            </ActionButton>
          </>
        }
        detail="Keep workspace, preview posture, and the current path visible before you save, build, or deploy."
        items={[
          {
            detail: workspaceId ?? "Switch workspaces from More before reopening this project.",
            label: "Workspace",
            statusLabel: projectQuery.data?.project.workspaceId === workspaceId ? "matched" : "checking",
            statusTone: projectQuery.data?.project.workspaceId === workspaceId ? "success" : "warning",
            value: workspaceId ?? "No workspace",
          },
          {
            detail: previewSummary.detail,
            label: "Project",
            statusLabel: previewSummary.label,
            statusTone: previewSummary.tone,
            value: projectQuery.data?.project.name ?? "Loading project",
          },
          {
            detail: hasUnsavedChanges
              ? "Local draft preserved on this device until you save or discard it."
              : selectedFile
                ? `Updated ${formatRelativeTime(selectedFile.updatedAt)}`
                : projectLocationModel.selectedPathDetail,
            label: "Path",
            statusLabel: hasUnsavedChanges
              ? "unsaved"
              : projectLocationModel.selectedPathStatusLabel,
            statusTone: hasUnsavedChanges ? "warning" : projectLocationModel.selectedPathTone,
            value: projectLocationModel.selectedPathLabel,
          },
        ]}
        title="Current context"
      />

      <ProjectScopeCard model={projectLocationModel} title="Project scope" />

      {!workspaceId ? (
        <NoticeCard title="Workspace unavailable" tone="warning">
          Pick a workspace before reopening this project from mobile.
        </NoticeCard>
      ) : null}
      {projectQuery.isLoading ? (
        <NoticeCard title="Loading project" tone="primary">
          Pulling files, artifacts, and preview posture for this project.
        </NoticeCard>
      ) : null}
      {projectErrorSummary ? (
        <NoticeCard
          action={
            <ActionButton onPress={() => void projectQuery.refetch()} size="compact" tone="secondary">
              Retry project
            </ActionButton>
          }
          title={projectErrorSummary.title}
          tone={projectErrorSummary.tone}
        >
          {projectErrorSummary.detail}
        </NoticeCard>
      ) : null}

      <Card variant="raised">
        <InlineRow>
          <Pill tone={previewSummary.tone}>{previewSummary.label}</Pill>
          <Pill tone={artifactSupport.tone}>{artifactSupport.statusLabel}</Pill>
          <Pill tone={projectQuery.data?.files.length ? "primary" : "neutral"}>
            {projectQuery.data?.files.length ?? 0} files
          </Pill>
          <Pill tone={projectFreshness.tone}>{projectFreshness.label}</Pill>
          {projectQuery.isFetching && projectQuery.data ? <Pill tone="primary">refreshing</Pill> : null}
        </InlineRow>
        <Heading level={1}>Preview and actions</Heading>
        <Muted>{previewSummary.detail}</Muted>
        <Muted>{projectFreshness.detail}</Muted>
        {latestProjectJob ? (
          <Muted>
            Latest project job: {latestProjectJob.type} {latestProjectJob.status.replaceAll("_", " ")}{" "}
            {formatRelativeTime(latestProjectJob.createdAt)}.
          </Muted>
        ) : null}
        {relatedJobs.length ? (
          <InlineRow>
            <Pill tone={relatedJobs.some((job) => job.type === "build" && !["blocked_by_policy", "canceled", "failed", "succeeded", "timed_out"].includes(job.status)) ? "warning" : "neutral"}>
              {getProjectActionLabel("build", relatedJobs, projectQuery.data?.project.type)}
            </Pill>
            <Pill tone={relatedJobs.some((job) => job.type === "deploy" && job.status === "succeeded") ? "success" : "neutral"}>
              {getProjectActionLabel("deploy", relatedJobs, projectQuery.data?.project.type)}
            </Pill>
          </InlineRow>
        ) : null}
        {statusMessage ? <Muted>{statusMessage}</Muted> : null}
        <ActionButton
          disabled={Boolean(busyAction) || (!previewPath && !latestArtifact)}
          onPress={() =>
            previewPath || latestArtifact
              ? void (async () => {
                  setBusyAction("preview");
                  try {
                    const target = previewPath
                      ? await api.fetchArtifactPreviewUrl(previewPath)
                      : await api.fetchArtifactAccessUrl(latestArtifact!.id);
                    setStatusMessage(
                      previewPath
                        ? "Opening a short-lived preview link for this project."
                        : "Opening a short-lived package artifact link for this project.",
                    );
                    await Linking.openURL(target.url);
                  } catch (error) {
                    setStatusMessage(getProjectActionMessage(error));
                  } finally {
                    setBusyAction(null);
                  }
                })()
              : undefined
          }
        >
          {busyAction === "preview" ? "Opening..." : previewPath ? artifactSupport.openActionLabel : latestArtifact ? "Download package" : artifactSupport.openActionLabel}
        </ActionButton>
        <InlineRow>
          <ActionButton
            disabled={busyAction !== null || !artifactSupport.buildSupported}
            onPress={() =>
              workspaceId && params.id && artifactSupport.buildSupported
                ? void (async () => {
                    const retryScope = `build:${workspaceId}:${params.id}`;
                    setBusyAction("build");
                    try {
                      const pendingBuild = await retryIntentStore.getOrCreate(
                        retryScope,
                        JSON.stringify({
                          action: "build",
                          projectId: params.id,
                          workspaceId,
                        }),
                        "build",
                      );
                      const response = await api.build(workspaceId, params.id, pendingBuild.key);
                      setStatusMessage("Build queued. Opening terminal so you can follow logs and status.");
                      await Promise.all([
                        queryClient.invalidateQueries({ queryKey: ["jobs", workspaceId] }),
                        queryClient.invalidateQueries({ queryKey: ["overview", workspaceId] }),
                        queryClient.invalidateQueries({ queryKey: ["project", params.id] }),
                      ]);
                      router.push(
                        buildRestorableSurfaceHref(
                          "terminal",
                          { jobId: response.job.id },
                          { projectId: params.id },
                        ) as Href,
                      );
                      await retryIntentStore.clear(retryScope);
                    } catch (error) {
                      setStatusMessage(getProjectActionMessage(error));
                    } finally {
                      setBusyAction(null);
                    }
                  })()
                : undefined
            }
            size="compact"
            tone="secondary"
          >
            {busyAction === "build" ? "Building..." : getProjectActionLabel("build", relatedJobs, projectQuery.data?.project.type)}
          </ActionButton>
          <ActionButton
            disabled={busyAction !== null || !artifactSupport.deploySupported}
            onPress={() =>
              workspaceId && params.id && artifactSupport.deploySupported
                ? void (async () => {
                    const retryScope = `deploy:${workspaceId}:${params.id}`;
                    setBusyAction("deploy");
                    try {
                      const pendingDeploy = await retryIntentStore.getOrCreate(
                        retryScope,
                        JSON.stringify({
                          action: "deploy",
                          projectId: params.id,
                          workspaceId,
                        }),
                        "deploy",
                      );
                      const response = await api.deploy(workspaceId, params.id, pendingDeploy.key);
                      setStatusMessage("Deploy queued. Opening terminal so you can monitor the artifact flow.");
                      await Promise.all([
                        queryClient.invalidateQueries({ queryKey: ["jobs", workspaceId] }),
                        queryClient.invalidateQueries({ queryKey: ["overview", workspaceId] }),
                        queryClient.invalidateQueries({ queryKey: ["project", params.id] }),
                      ]);
                      router.push(
                        buildRestorableSurfaceHref(
                          "terminal",
                          { jobId: response.job.id },
                          { projectId: params.id },
                        ) as Href,
                      );
                      await retryIntentStore.clear(retryScope);
                    } catch (error) {
                      setStatusMessage(getProjectActionMessage(error));
                    } finally {
                      setBusyAction(null);
                    }
                  })()
                : undefined
            }
            size="compact"
            tone="secondary"
          >
            {busyAction === "deploy" ? "Deploying..." : getProjectActionLabel("deploy", relatedJobs, projectQuery.data?.project.type)}
          </ActionButton>
        </InlineRow>
        {!artifactSupport.buildSupported || !artifactSupport.deploySupported ? (
          <NoticeCard title="Artifacts unavailable for this project type" tone="warning">
            {projectSurfaceSummary.detail}. You can still edit files, keep chat scoped to this project, and use terminal tabs here.
          </NoticeCard>
        ) : null}
      </Card>

      <Card>
        <InlineRow>
          <Heading>Recent project activity</Heading>
          <Pill tone={latestProjectJob && latestProjectJob.status === "succeeded" ? "success" : latestProjectJob ? "warning" : "neutral"}>
            {latestProjectJob ? latestProjectJob.status.replaceAll("_", " ") : "quiet"}
          </Pill>
        </InlineRow>
        <Muted>
          Build and deploy history stays here so the phone can tell the difference between not started, still running, failed, and preview ready.
        </Muted>
        {relatedJobs.slice(0, 3).map((job) => (
          <ListRow
            key={job.id}
            detail={`${job.type.replaceAll("_", " ")} · ${formatRelativeTime(job.createdAt)}`}
            onPress={() =>
              router.push(
                buildRestorableSurfaceHref(
                  "terminal",
                  { jobId: job.id },
                  { projectId: params.id },
                ) as Href,
              )
            }
            title={job.status.replaceAll("_", " ")}
          />
        ))}
        {!relatedJobs.length ? <Muted>No build or deploy work has landed for this project yet.</Muted> : null}
      </Card>

      <Card compact>
        <InlineRow>
          <Heading>Project files</Heading>
          <Pill tone={lane === "files" ? "primary" : "neutral"}>
            {lane === "files" ? "browse" : "edit"}
          </Pill>
          <Pill tone={Object.keys(localFileDrafts).length > 0 ? "warning" : "neutral"}>
            {Object.keys(localFileDrafts).length} unsaved
          </Pill>
        </InlineRow>
        <Muted>
          Search from the project root, reopen recent paths, and keep local drafts attached to this project so phone-sized file work stays anchored.
        </Muted>
        <InlineRow>
          <ActionButton
            onPress={() => setLane("files")}
            size="compact"
            tone={lane === "files" ? "primary" : "secondary"}
          >
            Files
          </ActionButton>
          <ActionButton
            disabled={!selectedFile}
            onPress={() => setLane("editor")}
            size="compact"
            tone={lane === "editor" ? "primary" : "secondary"}
          >
            Editor
          </ActionButton>
        </InlineRow>
      </Card>

      {quickAccessFiles.length ? (
        <Card>
          <InlineRow>
            <Heading>Quick access</Heading>
            <Pill tone="primary">{quickAccessFiles.length} ready</Pill>
          </InlineRow>
          <Muted>
            Recent paths and unsaved files stay close so you can bounce between edits without losing place.
          </Muted>
          {quickAccessFiles.slice(0, 5).map((file) => (
            <ListRow
              key={`quick:${file.id}`}
              accessory={
                <InlineRow>
                  {Object.prototype.hasOwnProperty.call(localFileDrafts, file.path) ? (
                    <Pill tone="warning">unsaved</Pill>
                  ) : null}
                  {selectedPath === file.path ? <Pill tone="primary">current</Pill> : null}
                </InlineRow>
              }
              detail={`Updated ${formatRelativeTime(file.updatedAt)}`}
              leading={
                <MaterialIcons
                  color={getProjectFileVisual(file.path).accent}
                  name={getProjectFileVisual(file.path).icon as keyof typeof MaterialIcons.glyphMap}
                  size={18}
                />
              }
              onPress={() => {
                setSelectedPath(file.path);
                setLane("editor");
              }}
              title={file.path}
              titleMono
            />
          ))}
        </Card>
      ) : null}

      {lane === "files" ? (
        <Card>
          <Heading>Files</Heading>
          <Muted>
            Search from the project root, then browse a real tree instead of a flat dump of paths. The editor still loads body content only when you open a file.
          </Muted>
          <Field
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setFileSearchQuery}
            placeholder="Search files"
            returnKeyType="search"
            value={fileSearchQuery}
          />
          <Muted>
            Showing {filteredFiles.length} of {projectQuery.data?.files.length ?? 0} files.
          </Muted>
          <View
            style={{
              borderColor: tokens.border,
              borderRadius: 18,
              borderWidth: 1,
              overflow: "hidden",
            }}
          >
            {fileTreeRows.map((row, index) =>
              row.kind === "directory" ? (
                <View
                  key={row.key}
                  style={{
                    alignItems: "center",
                    backgroundColor: tokens.mode === "light" ? "rgba(246, 238, 220, 0.68)" : "rgba(255,255,255,0.04)",
                    borderTopColor: index === 0 ? "transparent" : tokens.border,
                    borderTopWidth: index === 0 ? 0 : 1,
                    flexDirection: "row",
                    gap: 10,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                  }}
                >
                  <View style={{ width: row.depth * 16 }} />
                  <MaterialIcons color="#D97706" name="folder-open" size={20} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={{
                        color: tokens.text,
                        fontFamily: tokens.fontMonoStrong,
                        fontSize: 13,
                        fontWeight: "700",
                      }}
                    >
                      {row.name}
                    </Text>
                    <Text
                      style={{
                        color: tokens.textMuted,
                        fontFamily: tokens.fontMono,
                        fontSize: 11,
                      }}
                    >
                      {row.childCount} file{row.childCount === 1 ? "" : "s"}
                    </Text>
                  </View>
                </View>
              ) : (
                <ProjectTreeFileRow
                  key={row.key}
                  depth={row.depth}
                  filePath={row.file.path}
                  isSelected={selectedPath === row.file.path}
                  isUnsaved={Object.prototype.hasOwnProperty.call(localFileDrafts, row.file.path)}
                  onPress={() => {
                    setSelectedPath(row.file.path);
                    setLane("editor");
                  }}
                  tokens={tokens}
                  updatedAtLabel={formatRelativeTime(row.file.updatedAt)}
                />
              ),
            )}
          </View>
          {projectQuery.data?.files.length && filteredFiles.length === 0 ? (
            <NoticeCard title="No files match this search" tone="warning">
              Try a shorter path fragment or clear the search to see every project file again.
            </NoticeCard>
          ) : null}
          {!projectQuery.data?.files.length ? (
            <NoticeCard title="No files yet" tone="warning">
              This project record exists, but there are no files to inspect from mobile yet.
            </NoticeCard>
          ) : null}
        </Card>
      ) : (
        <>
          <Card>
            <Heading>Editor</Heading>
            {selectedFile ? <Muted mono>{selectedFile.path}</Muted> : <Muted>Select a file to edit.</Muted>}
            {selectedFile ? (
              <InlineRow>
                <Pill tone={fileFreshness.tone}>{fileFreshness.label}</Pill>
                {hasUnsavedChanges ? <Pill tone="warning">unsaved draft</Pill> : null}
                {fileQuery.isFetching && fileQuery.data ? <Pill tone="primary">refreshing</Pill> : null}
              </InlineRow>
            ) : null}
            {selectedFile && !fileQuery.isLoading && !hasUnsavedChanges ? (
              <Muted>No local edits yet.</Muted>
            ) : null}
            {selectedFile && hasUnsavedChanges ? (
              <Muted>
                Your local draft stays in place even if the server refreshes this file while the app is open.
              </Muted>
            ) : null}
            {fileQuery.isLoading ? (
              <NoticeCard title="Loading file" tone="primary">
                Pulling the latest file body for this path.
              </NoticeCard>
            ) : null}
            {fileErrorSummary ? (
              <NoticeCard
                action={
                  <ActionButton onPress={() => void fileQuery.refetch()} size="compact" tone="secondary">
                    Retry file
                  </ActionButton>
                }
                title={fileErrorSummary.title}
                tone={fileErrorSummary.tone}
              >
                {fileErrorSummary.detail}
              </NoticeCard>
            ) : null}
            {selectedFile && (fileQuery.data?.file || hasUnsavedChanges) ? (
              <View
                style={{
                  backgroundColor: tokens.mode === "light" ? selectedFileVisual.editorSurface : "rgba(255,255,255,0.03)",
                  borderColor: selectedFileVisual.accent,
                  borderRadius: 18,
                  borderWidth: 1,
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    alignItems: "center",
                    backgroundColor: tokens.mode === "light" ? selectedFileVisual.accentSoft : "rgba(255,255,255,0.06)",
                    borderBottomColor: tokens.mode === "light" ? selectedFileVisual.accent : tokens.border,
                    borderBottomWidth: 1,
                    flexDirection: "row",
                    gap: 10,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                  }}
                >
                  <MaterialIcons
                    color={selectedFileVisual.accent}
                    name={selectedFileVisual.icon as keyof typeof MaterialIcons.glyphMap}
                    size={20}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      numberOfLines={1}
                      style={{
                        color: tokens.text,
                        fontFamily: tokens.fontMonoStrong,
                        fontSize: 13,
                        fontWeight: "700",
                      }}
                    >
                      {selectedFileMetadata?.fileName ?? selectedFile.path}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{
                        color: tokens.textMuted,
                        fontFamily: tokens.fontMono,
                        fontSize: 11,
                      }}
                    >
                      {selectedFileMetadata?.directory ?? "project root"}
                    </Text>
                  </View>
                  <Pill tone="primary">{selectedFileVisual.badgeLabel}</Pill>
                </View>
                <Field
                  multiline
                  onChangeText={(nextValue) => {
                    setDraftContent(nextValue);
                    setLocalFileDrafts((current) =>
                      updateProjectFileDrafts({
                        fileDrafts: current,
                        nextContent: nextValue,
                        path: selectedFile.path,
                        serverContent: fileQuery.data?.file?.content,
                      }),
                    );
                  }}
                  style={{
                    backgroundColor: "transparent",
                    borderWidth: 0,
                    color: tokens.text,
                    fontFamily: tokens.fontMono,
                    lineHeight: 20,
                    minHeight: 300,
                    paddingHorizontal: 14,
                    paddingVertical: 14,
                    textAlignVertical: "top",
                  }}
                  value={draftContent}
                />
              </View>
            ) : null}
          </Card>
          {selectedFileMetadata ? (
            <Card compact variant="subtle">
              <InlineRow>
                <Heading level={3}>File metadata</Heading>
                <Pill tone={hasUnsavedChanges ? "warning" : "neutral"}>
                  {selectedFileMetadata.lineCount} lines
                </Pill>
              </InlineRow>
              <Muted>
                {selectedFileMetadata.fileName} ·{" "}
                {selectedFileMetadata.extension === "none"
                  ? "no extension"
                  : `.${selectedFileMetadata.extension}`}{" "}
                · {selectedFileMetadata.directory}
              </Muted>
              <Muted>Command focus: {projectLocationModel.commandFocusLabel}</Muted>
              <Muted>Updated {formatRelativeTime(selectedFileMetadata.updatedAt)}</Muted>
            </Card>
          ) : null}
          {selectedFile && (fileQuery.data?.file || hasUnsavedChanges) ? (
            <BottomDock>
              <InlineRow>
                <ActionButton onPress={() => setLane("files")} size="compact" tone="secondary">
                  Back to files
                </ActionButton>
                <ActionButton
                  disabled={busyAction !== null || !hasUnsavedChanges}
                  onPress={() =>
                    void (async () => {
                      setBusyAction("save");
                      try {
                        await api.saveFile(projectQuery.data!.project.id, selectedFile.path, draftContent);
                        const savedAt = new Date().toISOString();
                        setLocalFileDrafts((current) => {
                          const nextDrafts = { ...current };
                          delete nextDrafts[selectedFile.path];
                          return nextDrafts;
                        });
                        queryClient.setQueryData(
                          ["project-file", params.id, selectedFile.path],
                          (current:
                            | {
                                file: { content: string; id: string; path: string; updatedAt: string };
                              }
                            | undefined) =>
                            current
                              ? {
                                  ...current,
                                  file: {
                                    ...current.file,
                                    content: draftContent,
                                    updatedAt: savedAt,
                                  },
                                }
                              : current,
                        );
                        queryClient.setQueryData(
                          ["project", params.id],
                          (current:
                            | {
                                artifacts: Array<{ id: string; kind: string }>;
                                files: Array<{ id: string; path: string; updatedAt: string }>;
                                project: { id: string; name: string; previewUrl: string | null; workspaceId: string };
                              }
                            | undefined) =>
                            current
                              ? {
                                  ...current,
                                  files: current.files.map((file) =>
                                    file.path === selectedFile.path ? { ...file, updatedAt: savedAt } : file,
                                  ),
                                }
                              : current,
                        );
                        await Promise.all([
                          queryClient.invalidateQueries({ queryKey: ["project", params.id] }),
                          queryClient.invalidateQueries({ queryKey: ["project-file", params.id, selectedFile.path] }),
                        ]);
                        setStatusMessage("File saved. Preview and build actions now use the updated project state.");
                      } catch (error) {
                        setStatusMessage(
                          error instanceof Error ? error.message : "Could not save the file right now.",
                        );
                      } finally {
                        setBusyAction(null);
                      }
                    })()
                  }
                >
                  {busyAction === "save" ? "Saving..." : "Save file"}
                </ActionButton>
              </InlineRow>
            </BottomDock>
          ) : null}
        </>
      )}
    </Screen>
  );
}

function ProjectTreeFileRow({
  depth,
  filePath,
  isSelected,
  isUnsaved,
  onPress,
  tokens,
  updatedAtLabel,
}: {
  depth: number;
  filePath: string;
  isSelected: boolean;
  isUnsaved: boolean;
  onPress: () => void;
  tokens: ReturnType<typeof useThemeStyles>["tokens"];
  updatedAtLabel: string;
}) {
  const visual = getProjectFileVisual(filePath);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        alignItems: "center",
        backgroundColor: isSelected
          ? tokens.mode === "light"
            ? visual.accentSoft
            : "rgba(255,255,255,0.08)"
          : pressed
            ? tokens.mode === "light"
              ? "rgba(0,0,0,0.03)"
              : "rgba(255,255,255,0.04)"
            : "transparent",
        borderTopColor: tokens.border,
        borderTopWidth: 1,
        flexDirection: "row",
        gap: 10,
        paddingHorizontal: 14,
        paddingVertical: 11,
      })}
    >
      <View style={{ width: depth * 16 }} />
      <MaterialIcons
        color={visual.accent}
        name={visual.icon as keyof typeof MaterialIcons.glyphMap}
        size={19}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          numberOfLines={1}
          style={{
            color: tokens.text,
            fontFamily: tokens.fontMonoStrong,
            fontSize: 13,
            fontWeight: "700",
          }}
        >
          {filePath.split("/").pop() ?? filePath}
        </Text>
        <Text
          numberOfLines={1}
          style={{
            color: tokens.textMuted,
            fontFamily: tokens.fontMono,
            fontSize: 11,
          }}
        >
          {filePath}
        </Text>
      </View>
      <View style={{ alignItems: "flex-end", gap: 4 }}>
        {isUnsaved ? <Pill tone="warning">unsaved</Pill> : null}
        {isSelected ? <Pill tone="primary">selected</Pill> : null}
        {!isUnsaved && !isSelected ? (
          <Text
            style={{
              color: tokens.textMuted,
              fontFamily: tokens.fontMono,
              fontSize: 10,
            }}
          >
            {updatedAtLabel}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
