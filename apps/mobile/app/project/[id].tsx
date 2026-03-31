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
  Pill,
  Screen,
  SectionTitle,
} from "../../src/components/primitives";
import { api, buildArtifactUrl, createNonce, type RequestError } from "../../src/lib/api";
import { formatRelativeTime } from "../../src/lib/dashboard";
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
  const [busyAction, setBusyAction] = useState<"build" | "deploy" | "save" | null>(null);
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
  const previewUrl = projectQuery.data?.project.previewUrl ? buildArtifactUrl(projectQuery.data.project.previewUrl) : null;
  const previewStatus = previewUrl
    ? "Preview is ready to open from this device."
    : "No preview URL yet.";

  return (
    <Screen>
      <SectionTitle
        eyebrow="Project"
        title={projectQuery.data?.project.name ?? "Loading project"}
        detail="Files, preview, build, and deploy stay attached to a durable project record so the mobile app can always rehydrate state from the backend."
      />

      <Card variant="raised">
        <InlineRow>
          <Pill tone={previewUrl ? "success" : "neutral"}>{previewUrl ? "preview ready" : "no preview yet"}</Pill>
          <Pill tone={projectQuery.data?.files.length ? "primary" : "neutral"}>
            {projectQuery.data?.files.length ?? 0} files
          </Pill>
          {selectedFile ? <Pill tone="neutral">{selectedFile.path}</Pill> : null}
        </InlineRow>
        <Heading level={1}>Preview and actions</Heading>
        <Muted>{previewStatus}</Muted>
        {statusMessage ? <Muted>{statusMessage}</Muted> : null}
        <ActionButton disabled={Boolean(busyAction) || !previewUrl} onPress={() => (previewUrl ? void Linking.openURL(previewUrl) : undefined)}>
          Open preview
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
            {busyAction === "build" ? "Building..." : "Build preview"}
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
            {busyAction === "deploy" ? "Deploying..." : "Deploy artifact"}
          </ActionButton>
        </InlineRow>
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
          <Muted>File paths load first. The editor fetches the selected file body only when you open it.</Muted>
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
          {!projectQuery.data?.files.length ? <Muted>No files yet.</Muted> : null}
        </Card>
      ) : (
        <>
          <Card>
            <Heading>Editor</Heading>
            {selectedFile ? <Muted mono>{selectedFile.path}</Muted> : <Muted>Select a file to edit.</Muted>}
            {selectedFile && !fileQuery.isLoading && !hasUnsavedChanges ? (
              <Muted>No local edits yet.</Muted>
            ) : null}
            {fileQuery.isLoading ? <Muted>Loading file content...</Muted> : null}
            {fileQuery.error instanceof Error ? <Muted>{fileQuery.error.message}</Muted> : null}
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
