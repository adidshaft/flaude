import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Linking, Text } from "react-native";
import { Card, Field, Label, Screen, SectionTitle, ActionButton, Muted } from "../../src/components/primitives";
import { api, buildArtifactUrl, createNonce } from "../../src/lib/api";
import { useSessionStore } from "../../src/state/session";

export default function ProjectDetailScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
  const [busyAction, setBusyAction] = useState<"build" | "deploy" | "save" | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const projectQuery = useQuery({
    enabled: Boolean(params.id),
    queryFn: () => api.fetchProject(params.id),
    queryKey: ["project", params.id],
  });
  const [fileContent, setFileContent] = useState("");

  const firstFile = projectQuery.data?.files[0];
  const previewUrl = projectQuery.data?.project.previewUrl ? buildArtifactUrl(projectQuery.data.project.previewUrl) : null;

  return (
    <Screen>
      <SectionTitle
        eyebrow="Project"
        title={projectQuery.data?.project.name ?? "Loading project"}
        detail="Files, preview, build, and deploy stay attached to a durable project record so the mobile app can always rehydrate state from the backend."
      />

      <Card>
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Preview</Text>
        <Muted>{previewUrl ?? "No preview URL yet."}</Muted>
        {statusMessage ? <Muted>{statusMessage}</Muted> : null}
        <ActionButton disabled={Boolean(busyAction)} onPress={() => (previewUrl ? void Linking.openURL(previewUrl) : undefined)}>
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
        <Text style={{ color: "#1f1a17", fontSize: 18, fontWeight: "700" }}>Files</Text>
        {projectQuery.data?.files.map((file) => (
          <Muted key={file.id}>{file.path}</Muted>
        ))}
        {firstFile ? (
          <>
            <Label>Edit {firstFile.path}</Label>
            <Field
              multiline
              onChangeText={setFileContent}
              onFocus={() => setFileContent(firstFile.content)}
              value={fileContent || firstFile.content}
            />
            <ActionButton
              disabled={busyAction !== null}
              onPress={() =>
                void (async () => {
                  setBusyAction("save");
                  try {
                    await api.saveFile(projectQuery.data!.project.id, firstFile.path, fileContent || firstFile.content);
                    await queryClient.invalidateQueries({ queryKey: ["project", params.id] });
                  } finally {
                    setBusyAction(null);
                  }
                })()
              }
            >
              {busyAction === "save" ? "Saving..." : "Save file"}
            </ActionButton>
          </>
        ) : (
          <Muted>No files yet.</Muted>
        )}
      </Card>
    </Screen>
  );
}
