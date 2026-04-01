export type WorkspaceSummary = {
  id: string;
  name: string;
  status: string;
};

export type OnboardingPrimer = {
  detail: string;
  title: string;
};

function isActiveWorkspace(workspace: WorkspaceSummary) {
  return workspace.status === "active";
}

export function pickPreferredWorkspaceId(
  workspaces: WorkspaceSummary[] | null | undefined,
  preferredWorkspaceId: string | null | undefined,
) {
  const entries = workspaces ?? [];
  if (!entries.length) {
    return null;
  }

  if (preferredWorkspaceId && entries.some((workspace) => workspace.id === preferredWorkspaceId)) {
    return preferredWorkspaceId;
  }

  return entries.find(isActiveWorkspace)?.id ?? entries[0]?.id ?? null;
}

export function getOnboardingPrimer(): OnboardingPrimer[] {
  return [
    {
      detail: "Sign in with an invited workspace account. Flaude stays operator-gated while the beta is private.",
      title: "Invite-only beta",
    },
    {
      detail: "Live provider turns use your workspace key first. Managed usage stays on approved plans and admin workflows.",
      title: "BYOK-first access",
    },
    {
      detail: "Start in Chat for the first useful turn, then move to Projects or CLI only when the work asks for it.",
      title: "First-value path",
    },
  ];
}

export function getActivationCopy(options: {
  currentWorkspaceId: string | null;
  workspaces: WorkspaceSummary[] | null | undefined;
}) {
  const { currentWorkspaceId, workspaces } = options;
  const total = workspaces?.length ?? 0;
  const activeWorkspace = workspaces?.find((workspace) => workspace.id === currentWorkspaceId) ?? null;

  if (!total) {
    return {
      detail:
        "Once you sign in, Flaude will open the workspace that the backend marks as current. If none is available, ask the operator to finish activation.",
      title: "Workspace activation",
    };
  }

  if (activeWorkspace) {
    return {
      detail: `${activeWorkspace.name} is ready. Chat, Projects, CLI, and Usage stay tied to that workspace, while More holds the launch posture details.`,
      title: "Workspace ready",
    };
  }

  return {
    detail: `Flaude found ${total} workspace${total === 1 ? "" : "s"}. It will use the first active workspace so you can start moving without a picker detour.`,
    title: "Workspace activation",
  };
}

export function getByokPrimer() {
  return {
    detail:
      "BYOK means your workspace supplies the live provider key. It keeps launch costs and entitlement truth visible without implying free or unlimited usage.",
    title: "What BYOK means here",
  };
}
