import { useEffect, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Linking } from "react-native";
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
} from "../../src/components/primitives";
import { api, createNonce, type RequestError } from "../../src/lib/api";
import { formatRelativeTime } from "../../src/lib/dashboard";
import { getProjectActionLabel, getProjectPreviewState, getProjectRelatedJobs } from "../../src/lib/project-detail";
import { getFreshnessState, getSurfaceErrorSummary } from "../../src/lib/surface-feedback";
import { useScreenActive } from "../../src/lib/use-screen-active";
import { useSessionStore } from "../../src/state/session";

function getProjectActionMessage(error: unknown) {
  if ((error as RequestError | undefined)?.code === "step_up_required") {
    return "Deploy requires fresh step-up auth. Open More, then Workspace access and unlock, refresh the unlock window with your password, and try deploy again.";
  }

  return error instanceof Error ? error.message : "That action could not be completed right now.";
}

export default function ProjectDetailScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const screenActive = useScreenActive("project");
  const [busyAction, setBusyAction] = useState<"build" | "deploy" | "preview" | "save" | null>(null);
  const [lane, setLane] = useState<"editor" | "files">("files");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [draftContent, setDraftContent] = useState("");
  const lastLoadedFileRef = useRef<{ content: string; path: string } | null>(null);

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
    setSelectedPath(null);
    setDraftContent("");
    lastLoadedFileRef.current = null;
  }, [params.id, workspaceId]);

  useEffect(() => {
    const files = projectQuery.data?.files ?? [];

    if (!files.length) {
      if (selectedPath !== null) {
        setSelectedPath(null);
      }
      return;
    }

    if (selectedPath && files.some((file) => file.path === selectedPath)) {
      return;
    }

    setSelectedPath(files[0]?.path ?? null);
  }, [projectQuery.data?.files, selectedPath]);

  useEffect(() => {
    if (!selectedPath || !fileQuery.data?.file) {
      if (draftContent !== "") {
        setDraftContent("");
      }
      lastLoadedFileRef.current = null;
      return;
    }

    if (
      lastLoadedFileRef.current?.path !== selectedPath ||
      lastLoadedFileRef.current.content !== fileQuery.data.file.content
    ) {
      setDraftContent(fileQuery.data.file.content);
      lastLoadedFileRef.current = {
        content: fileQuery.data.file.content,
        path: selectedPath,
      };
    }
  }, [draftContent, fileQuery.data?.file, selectedPath]);
  const selectedFile = projectQuery.data?.files.find((file) => file.path === selectedPath) ?? projectQuery.data?.files[0] ?? null;
  const hasUnsavedChanges =
    selectedFile !== null &&
    fileQuery.data?.file.content !== undefined &&
    draftContent !== fileQuery.data.file.content;
  const previewPath = projectQuery.data?.project.previewUrl ?? null;
  const relatedJobs = getProjectRelatedJobs(params.id, jobsQuery.data?.jobs ?? []);
  const previewSummary = getProjectPreviewState(projectQuery.data?.project ?? null, relatedJobs);
  const latestProjectJob = relatedJobs[0] ?? null;
  const projectFreshness = getFreshnessState(projectQuery.dataUpdatedAt);
  const fileFreshness = getFreshnessState(fileQuery.dataUpdatedAt);
  const projectErrorSummary = projectQuery.error ? getSurfaceErrorSummary(projectQuery.error) : null;
  const fileErrorSummary = fileQuery.error ? getSurfaceErrorSummary(fileQuery.error) : null;

  return (
    <Screen>
      <SectionTitle
        eyebrow="Project"
        title={projectQuery.data?.project.name ?? "Loading project"}
        detail="Files, preview posture, build state, and deploy history stay attached to a durable project record so the phone can reopen honest state after interruption."
      />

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
              {getProjectActionLabel("build", relatedJobs)}
            </Pill>
            <Pill tone={relatedJobs.some((job) => job.type === "deploy" && job.status === "succeeded") ? "success" : "neutral"}>
              {getProjectActionLabel("deploy", relatedJobs)}
            </Pill>
          </InlineRow>
        ) : null}
        {statusMessage ? <Muted>{statusMessage}</Muted> : null}
        <ActionButton
          disabled={Boolean(busyAction) || !previewPath}
          onPress={() =>
            previewPath
              ? void (async () => {
                  setBusyAction("preview");
                  try {
                    const preview = await api.fetchArtifactPreviewUrl(previewPath);
                    setStatusMessage("Opening a short-lived preview link for this project.");
                    await Linking.openURL(preview.url);
                  } catch (error) {
                    setStatusMessage(getProjectActionMessage(error));
                  } finally {
                    setBusyAction(null);
                  }
                })()
              : undefined
          }
        >
          {busyAction === "preview" ? "Opening..." : "Open preview"}
        </ActionButton>
        <InlineRow>
          <ActionButton
            disabled={busyAction !== null}
            onPress={() =>
              workspaceId && params.id
                ? void (async () => {
                    setBusyAction("build");
                    try {
                      const response = await api.build(workspaceId, params.id, createNonce("build"));
                      setStatusMessage("Build queued. Opening the runs screen so you can follow logs and status.");
                      await queryClient.invalidateQueries({ queryKey: ["project", params.id] });
                      router.push({
                        pathname: "/(tabs)/runs",
                        params: { jobId: response.job.id },
                      });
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
            {busyAction === "build" ? "Building..." : getProjectActionLabel("build", relatedJobs)}
          </ActionButton>
          <ActionButton
            disabled={busyAction !== null}
            onPress={() =>
              workspaceId && params.id
                ? void (async () => {
                    setBusyAction("deploy");
                    try {
                      const response = await api.deploy(workspaceId, params.id, createNonce("deploy"));
                      setStatusMessage("Deploy queued. Opening the runs screen so you can monitor the artifact flow.");
                      await queryClient.invalidateQueries({ queryKey: ["project", params.id] });
                      router.push({
                        pathname: "/(tabs)/runs",
                        params: { jobId: response.job.id },
                      });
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
            {busyAction === "deploy" ? "Deploying..." : getProjectActionLabel("deploy", relatedJobs)}
          </ActionButton>
        </InlineRow>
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
              router.push({
                pathname: "/(tabs)/runs",
                params: { jobId: job.id },
              })
            }
            title={job.status.replaceAll("_", " ")}
          />
        ))}
        {!relatedJobs.length ? <Muted>No build or deploy work has landed for this project yet.</Muted> : null}
      </Card>

      <Card compact>
        <InlineRow>
          <Heading>Workspace files</Heading>
          <Pill tone={lane === "files" ? "primary" : "neutral"}>
            {lane === "files" ? "browse" : "edit"}
          </Pill>
        </InlineRow>
        <Muted>Browse file paths first, then open the editor only when you need it.</Muted>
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

      {lane === "files" ? (
        <Card>
          <Heading>Files</Heading>
          <Muted>File paths load first. The editor fetches body content only when you open a file, which keeps the project screen lighter on a phone.</Muted>
          {projectQuery.data?.files.map((file) => (
            <ListRow
              key={file.id}
              accessory={
                selectedPath === file.path
                  ? hasUnsavedChanges && selectedFile?.path === file.path
                    ? "Unsaved"
                    : "Selected"
                  : undefined
              }
              detail={`Updated ${formatRelativeTime(file.updatedAt)}`}
              onPress={() => {
                setSelectedPath(file.path);
                setLane("editor");
              }}
              title={file.path}
              titleMono
            />
          ))}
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
              {fileQuery.isFetching && fileQuery.data ? <Pill tone="primary">refreshing</Pill> : null}
            </InlineRow>
          ) : null}
          {selectedFile && !fileQuery.isLoading && !hasUnsavedChanges ? (
            <Muted>No local edits yet.</Muted>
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
            {selectedFile && fileQuery.data?.file ? (
              <Field multiline onChangeText={setDraftContent} style={{ minHeight: 260, textAlignVertical: "top" }} value={draftContent} />
            ) : null}
          </Card>
          {selectedFile && fileQuery.data?.file ? (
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
                        lastLoadedFileRef.current = {
                          content: draftContent,
                          path: selectedFile.path,
                        };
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
