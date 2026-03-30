import { useEffect, useMemo, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Linking } from "react-native";
import { ActionButton, Card, Field, Heading, ListRow, Muted, Screen, SectionTitle } from "../../src/components/primitives";
import { api, buildArtifactUrl, createNonce } from "../../src/lib/api";
import { formatRelativeTime } from "../../src/lib/dashboard";
import {
  draftStore,
  normalizeProjectDraft,
  projectDraftsEqual,
  type ProjectDraft,
} from "../../src/lib/drafts";
import { useSessionStore } from "../../src/state/session";

export default function ProjectDetailScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const [busyAction, setBusyAction] = useState<"build" | "deploy" | "save" | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [draftContent, setDraftContent] = useState("");
  const [editorDraft, setEditorDraft] = useState<ProjectDraft | null>(null);
  const [editorDraftRestored, setEditorDraftRestored] = useState(false);
  const [baselineOverrides, setBaselineOverrides] = useState<Record<string, string>>({});
  const persistTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestPersistContextRef = useRef<{
    draft: ProjectDraft | null;
    projectId: string | null;
    restored: boolean;
    workspaceId: string | null;
  }>({
    draft: null,
    projectId: null,
    restored: false,
    workspaceId: null,
  });
  const lastPersistedDraftRef = useRef<ProjectDraft | null | undefined>(undefined);

  const projectQuery = useQuery({
    enabled: Boolean(params.id),
    queryFn: () => api.fetchProject(params.id),
    queryKey: ["project", params.id],
    staleTime: 30_000,
  });
  const selectedPathForQuery =
    selectedPath && projectQuery.data?.files.some((file) => file.path === selectedPath)
      ? selectedPath
      : null;
  const fileQuery = useQuery({
    enabled: Boolean(params.id && selectedPathForQuery),
    queryFn: () => api.fetchProjectFile(params.id, selectedPathForQuery!),
    queryKey: ["project-file", params.id, selectedPathForQuery],
    staleTime: 30_000,
  });

  useEffect(() => {
    let cancelled = false;
    const previousPersistContext = latestPersistContextRef.current;

    if (
      persistTimeoutRef.current !== null &&
      previousPersistContext.workspaceId &&
      previousPersistContext.projectId &&
      previousPersistContext.restored
    ) {
      clearTimeout(persistTimeoutRef.current);
      persistTimeoutRef.current = null;
      lastPersistedDraftRef.current = previousPersistContext.draft;
      void draftStore.saveProjectDraft(
        previousPersistContext.workspaceId,
        previousPersistContext.projectId,
        previousPersistContext.draft,
      );
    } else if (persistTimeoutRef.current !== null) {
      clearTimeout(persistTimeoutRef.current);
      persistTimeoutRef.current = null;
    }

    setSelectedPath(null);
    setDraftContent("");
    setEditorDraft(null);
    setEditorDraftRestored(false);
    setBaselineOverrides({});
    lastPersistedDraftRef.current = undefined;

    if (!workspaceId || !params.id) {
      setEditorDraftRestored(true);
      return () => {
        cancelled = true;
      };
    }

    void draftStore.readProjectDraft(workspaceId, params.id).then((storedDraft) => {
      if (cancelled) {
        return;
      }
      lastPersistedDraftRef.current = storedDraft;
      setEditorDraft(storedDraft);
      setEditorDraftRestored(true);
    });

    return () => {
      cancelled = true;
    };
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

    if (editorDraft?.selectedPath && files.some((file) => file.path === editorDraft.selectedPath)) {
      setSelectedPath(editorDraft.selectedPath);
      return;
    }

    setSelectedPath(files[0]?.path ?? null);
  }, [editorDraft?.selectedPath, projectQuery.data?.files, selectedPath]);

  useEffect(() => {
    if (!selectedPath) {
      setDraftContent("");
      return;
    }

    const storedContent = editorDraft?.fileDrafts[selectedPath];
    if (storedContent !== undefined) {
      setDraftContent(storedContent);
      return;
    }

    if (fileQuery.data?.file.content !== undefined) {
      setDraftContent(fileQuery.data.file.content);
      return;
    }

    setDraftContent("");
  }, [editorDraft?.fileDrafts, fileQuery.data?.file.content, selectedPath]);

  useEffect(() => {
    if (!selectedPath || fileQuery.data?.file.content === undefined) {
      return;
    }

    if (baselineOverrides[selectedPath] === fileQuery.data.file.content) {
      setBaselineOverrides((current) => {
        const next = { ...current };
        delete next[selectedPath];
        return next;
      });
    }
  }, [baselineOverrides, fileQuery.data?.file.content, selectedPath]);

  const effectiveBaselineContent = useMemo(() => {
    if (!selectedPath) {
      return undefined;
    }

    return baselineOverrides[selectedPath] ?? fileQuery.data?.file.content;
  }, [baselineOverrides, fileQuery.data?.file.content, selectedPath]);
  const selectedFile = projectQuery.data?.files.find((file) => file.path === selectedPath) ?? projectQuery.data?.files[0] ?? null;
  const hasUnsavedChanges =
    selectedFile !== null &&
    effectiveBaselineContent !== undefined &&
    draftContent !== effectiveBaselineContent;
  const previewUrl = projectQuery.data?.project.previewUrl ? buildArtifactUrl(projectQuery.data.project.previewUrl) : null;

  useEffect(() => {
    latestPersistContextRef.current = {
      draft: editorDraft,
      projectId: params.id ?? null,
      restored: editorDraftRestored,
      workspaceId: workspaceId ?? null,
    };
  }, [editorDraft, editorDraftRestored, params.id, workspaceId]);

  useEffect(() => {
    if (!workspaceId || !params.id || !editorDraftRestored || !selectedPath) {
      return;
    }

    const nextDraft = normalizeProjectDraft({
      fileDrafts: editorDraft?.fileDrafts ?? {},
      selectedPath,
    });

    if (projectDraftsEqual(editorDraft, nextDraft)) {
      return;
    }

    setEditorDraft(nextDraft);
  }, [editorDraft, editorDraftRestored, params.id, selectedPath, workspaceId]);

  useEffect(() => {
    if (
      !workspaceId ||
      !params.id ||
      !editorDraftRestored ||
      !selectedPath ||
      effectiveBaselineContent === undefined
    ) {
      return;
    }

    const nextFileDrafts = { ...(editorDraft?.fileDrafts ?? {}) };
    if (draftContent === effectiveBaselineContent) {
      delete nextFileDrafts[selectedPath];
    } else {
      nextFileDrafts[selectedPath] = draftContent;
    }

    const nextDraft = normalizeProjectDraft({
      fileDrafts: nextFileDrafts,
      selectedPath,
    });

    if (projectDraftsEqual(editorDraft, nextDraft)) {
      return;
    }

    setEditorDraft(nextDraft);
  }, [
    draftContent,
    editorDraft,
    editorDraftRestored,
    effectiveBaselineContent,
    params.id,
    selectedPath,
    workspaceId,
  ]);

  useEffect(() => {
    if (!workspaceId || !params.id || !editorDraftRestored) {
      return;
    }

    if (projectDraftsEqual(lastPersistedDraftRef.current ?? null, editorDraft)) {
      return;
    }

    if (persistTimeoutRef.current !== null) {
      clearTimeout(persistTimeoutRef.current);
    }

    const draftToPersist = editorDraft;
    const targetWorkspaceId = workspaceId;
    const targetProjectId = params.id;

    persistTimeoutRef.current = setTimeout(() => {
      persistTimeoutRef.current = null;
      lastPersistedDraftRef.current = draftToPersist;
      void draftStore.saveProjectDraft(targetWorkspaceId, targetProjectId, draftToPersist);
    }, 250);
  }, [editorDraft, editorDraftRestored, params.id, workspaceId]);

  useEffect(() => {
    return () => {
      const pendingPersist = latestPersistContextRef.current;
      if (
        persistTimeoutRef.current === null ||
        !pendingPersist.workspaceId ||
        !pendingPersist.projectId ||
        !pendingPersist.restored
      ) {
        return;
      }

      clearTimeout(persistTimeoutRef.current);
      persistTimeoutRef.current = null;
      lastPersistedDraftRef.current = pendingPersist.draft;
      void draftStore.saveProjectDraft(
        pendingPersist.workspaceId,
        pendingPersist.projectId,
        pendingPersist.draft,
      );
    };
  }, []);

  return (
    <Screen>
      <SectionTitle
        eyebrow="Project"
        title={projectQuery.data?.project.name ?? "Loading project"}
        detail="Files, preview, build, and deploy stay attached to a durable project record so the mobile app can always rehydrate state from the backend."
      />

      <Card variant="raised">
        <Heading level={1}>Preview and actions</Heading>
        <Muted>{previewUrl ?? "No preview URL yet."}</Muted>
        {statusMessage ? <Muted>{statusMessage}</Muted> : null}
        <ActionButton disabled={Boolean(busyAction) || !previewUrl} onPress={() => (previewUrl ? void Linking.openURL(previewUrl) : undefined)}>
          Open preview
        </ActionButton>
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
                  } finally {
                    setBusyAction(null);
                  }
                })()
              : undefined
          }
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
                  } finally {
                    setBusyAction(null);
                  }
                })()
              : undefined
          }
          tone="secondary"
        >
          {busyAction === "deploy" ? "Deploying..." : "Deploy artifact"}
        </ActionButton>
      </Card>

      <Card>
        <Heading>Files</Heading>
        <Muted>File paths load first. The editor fetches the selected file body only when you open it.</Muted>
        {projectQuery.data?.files.map((file) => (
          <ListRow
            key={file.id}
            accessory={
              editorDraft?.fileDrafts[file.path] !== undefined
                ? selectedPath === file.path
                  ? "Draft"
                  : "Unsaved"
                : selectedPath === file.path
                  ? "Selected"
                  : undefined
            }
            detail={`Updated ${formatRelativeTime(file.updatedAt)}`}
            onPress={() => setSelectedPath(file.path)}
            title={file.path}
            titleMono
          />
        ))}
        {!projectQuery.data?.files.length ? <Muted>No files yet.</Muted> : null}
      </Card>

      <Card>
        <Heading>Editor</Heading>
        {selectedFile ? <Muted mono>{selectedFile.path}</Muted> : <Muted>Select a file to edit.</Muted>}
        {editorDraft?.fileDrafts[selectedFile?.path ?? ""] !== undefined ? (
          <Muted>Restored local draft. Saving will replace the project file.</Muted>
        ) : selectedFile && !fileQuery.isLoading && !hasUnsavedChanges ? (
          <Muted>No local edits yet.</Muted>
        ) : null}
        {fileQuery.isLoading ? <Muted>Loading file content...</Muted> : null}
        {fileQuery.error instanceof Error ? <Muted>{fileQuery.error.message}</Muted> : null}
        {selectedFile && fileQuery.data?.file ? (
          <>
            <Field multiline onChangeText={setDraftContent} value={draftContent} />
            <ActionButton
              disabled={busyAction !== null || !hasUnsavedChanges}
              onPress={() =>
                void (async () => {
                  setBusyAction("save");
                  try {
                    await api.saveFile(projectQuery.data!.project.id, selectedFile.path, draftContent);
                    setBaselineOverrides((current) => ({
                      ...current,
                      [selectedFile.path]: draftContent,
                    }));
                    const nextFileDrafts = { ...(editorDraft?.fileDrafts ?? {}) };
                    delete nextFileDrafts[selectedFile.path];
                    const nextDraft = normalizeProjectDraft({
                      fileDrafts: nextFileDrafts,
                      selectedPath: selectedFile.path,
                    });
                    setEditorDraft(nextDraft);
                    if (persistTimeoutRef.current !== null) {
                      clearTimeout(persistTimeoutRef.current);
                      persistTimeoutRef.current = null;
                    }
                    lastPersistedDraftRef.current = nextDraft;
                    if (workspaceId) {
                      await draftStore.saveProjectDraft(workspaceId, params.id, nextDraft);
                    }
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
          </>
        ) : null}
      </Card>
    </Screen>
  );
}
