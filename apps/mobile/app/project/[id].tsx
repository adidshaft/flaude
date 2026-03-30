import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Linking } from "react-native";
import { ActionButton, Card, Field, Heading, ListRow, Muted, Screen, SectionTitle } from "../../src/components/primitives";
import { api, buildArtifactUrl, createNonce } from "../../src/lib/api";
import { formatRelativeTime } from "../../src/lib/dashboard";
import { useSessionStore } from "../../src/state/session";

export default function ProjectDetailScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const [busyAction, setBusyAction] = useState<"build" | "deploy" | "save" | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [draftContent, setDraftContent] = useState("");

  const projectQuery = useQuery({
    enabled: Boolean(params.id),
    queryFn: () => api.fetchProject(params.id),
    queryKey: ["project", params.id],
    staleTime: 30_000,
  });
  const fileQuery = useQuery({
    enabled: Boolean(params.id && selectedPath),
    queryFn: () => api.fetchProjectFile(params.id, selectedPath!),
    queryKey: ["project-file", params.id, selectedPath],
  });

  useEffect(() => {
    if (!selectedPath && projectQuery.data?.files[0]?.path) {
      setSelectedPath(projectQuery.data.files[0].path);
    }
  }, [projectQuery.data?.files, selectedPath]);

  useEffect(() => {
    if (fileQuery.data?.file.content !== undefined) {
      setDraftContent(fileQuery.data.file.content);
    }
  }, [fileQuery.data?.file.content, fileQuery.data?.file.path]);

  const selectedFile = projectQuery.data?.files.find((file) => file.path === selectedPath) ?? projectQuery.data?.files[0] ?? null;
  const previewUrl = projectQuery.data?.project.previewUrl ? buildArtifactUrl(projectQuery.data.project.previewUrl) : null;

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
            accessory={selectedPath === file.path ? "Selected" : undefined}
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
        {fileQuery.isLoading ? <Muted>Loading file content...</Muted> : null}
        {fileQuery.error instanceof Error ? <Muted>{fileQuery.error.message}</Muted> : null}
        {selectedFile && fileQuery.data?.file ? (
          <>
            <Field multiline onChangeText={setDraftContent} value={draftContent} />
            <ActionButton
              disabled={busyAction !== null}
              onPress={() =>
                void (async () => {
                  setBusyAction("save");
                  try {
                    await api.saveFile(projectQuery.data!.project.id, selectedFile.path, draftContent);
                    await Promise.all([
                      queryClient.invalidateQueries({ queryKey: ["project", params.id] }),
                      queryClient.invalidateQueries({ queryKey: ["project-file", params.id, selectedFile.path] }),
                    ]);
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
