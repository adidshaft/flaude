import { useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Linking, Text } from "react-native";
import { Card, Field, Label, Screen, SectionTitle, ActionButton, Muted } from "../../src/components/primitives";
import { api, buildArtifactUrl, createNonce } from "../../src/lib/api";
import { useSessionStore } from "../../src/state/session";

export default function ProjectDetailScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();
  const workspaceId = useSessionStore((state) => state.currentWorkspaceId);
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
        <ActionButton onPress={() => (previewUrl ? void Linking.openURL(previewUrl) : undefined)}>
          Open preview
        </ActionButton>
        <ActionButton
          onPress={() =>
            workspaceId && params.id
              ? void api.build(workspaceId, params.id, createNonce("build")).then(() =>
                  queryClient.invalidateQueries({ queryKey: ["project", params.id] }),
                )
              : undefined
          }
          tone="secondary"
        >
          Build preview
        </ActionButton>
        <ActionButton
          onPress={() =>
            workspaceId && params.id
              ? void api.deploy(workspaceId, params.id, createNonce("deploy")).then(() =>
                  queryClient.invalidateQueries({ queryKey: ["project", params.id] }),
                )
              : undefined
          }
          tone="secondary"
        >
          Deploy artifact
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
              onPress={() =>
                void api.saveFile(projectQuery.data!.project.id, firstFile.path, fileContent || firstFile.content).then(() =>
                  queryClient.invalidateQueries({ queryKey: ["project", params.id] }),
                )
              }
            >
              Save file
            </ActionButton>
          </>
        ) : (
          <Muted>No files yet.</Muted>
        )}
      </Card>
    </Screen>
  );
}
