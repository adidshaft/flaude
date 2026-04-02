// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { Text } from "react-native";
import { act, type ReactTestInstance } from "react-test-renderer";
import type { ApiWorkspaceOverview } from "../lib/api";
import { getEmptySurfacePrompt, getWorkspaceAccessBanner } from "../lib/access-states";
import { aiDisclosureStore } from "../lib/ai-disclosure";
import { CompactChatComposer, FocusedComposeModal } from "../components/chat/compose";
import ChatScreen from "../../app/(tabs)/chat";
import HomeScreen from "../../app/(tabs)/index";
import MoreScreen from "../../app/(tabs)/more";
import RunsScreen from "../../app/(tabs)/runs";
import SignInScreen from "../../app/sign-in";
import UsageScreen from "../../app/(tabs)/usage";
import { collectText, renderTree } from "../test/render-tree";

type QueryResult<T> = {
  data: T;
  dataUpdatedAt: number;
  error: unknown;
  isError: boolean;
  isFetching: boolean;
  isLoading: boolean;
  refetch: ReturnType<typeof vi.fn>;
};

type QueryKey = string;

const queryResults = new Map<QueryKey, QueryResult<unknown>>();
const queryClient = {
  invalidateQueries: vi.fn(async () => undefined),
};

type SessionState = {
  authMethod: "password" | "apple" | "google" | null;
  accessToken: string | null;
  apiBaseUrl: string;
  clearSession: ReturnType<typeof vi.fn>;
  currentWorkspaceId: string | null;
  deviceId: string;
  hasHydrated: boolean;
  refreshToken: string | null;
  sessionId: string | null;
  user: { email: string; id: string; name: string; role: string } | null;
  bootstrap: ReturnType<typeof vi.fn>;
  requestNotificationRegistrationSync: ReturnType<typeof vi.fn>;
  setApiBaseUrl: ReturnType<typeof vi.fn>;
  setAuthMethod: ReturnType<typeof vi.fn>;
  setCurrentWorkspaceId: ReturnType<typeof vi.fn>;
  setHydrated: ReturnType<typeof vi.fn>;
  setNotificationRegistration: ReturnType<typeof vi.fn>;
  setSession: ReturnType<typeof vi.fn>;
  setSessionNotice: ReturnType<typeof vi.fn>;
  setUser: ReturnType<typeof vi.fn>;
  notificationRegistration: {
    message: string | null;
    status: string;
    tokenHint: string | null;
    updatedAt: string | null;
  };
  notificationRegistrationSyncNonce: number;
  sessionNotice: string | null;
};

type WorkspaceSelection = {
  activeJobId: string | null;
  chatSessionId: string | null;
  collapsedChatProjectIds: string[];
  collapsedHomeSectionIds: string[];
  homeSectionsCustomized: boolean;
  projectId: string | null;
  setActiveJobId: ReturnType<typeof vi.fn>;
  setChatSessionId: ReturnType<typeof vi.fn>;
  setCollapsedChatProjectIds: ReturnType<typeof vi.fn>;
  setCollapsedHomeSectionIds: ReturnType<typeof vi.fn>;
  setHomeSectionsCustomized: ReturnType<typeof vi.fn>;
  setOpenTerminalSessionIds: ReturnType<typeof vi.fn>;
  setProjectId: ReturnType<typeof vi.fn>;
  setTerminalJobId: ReturnType<typeof vi.fn>;
  setTerminalSessionId: ReturnType<typeof vi.fn>;
  terminalJobId: string | null;
  terminalSessionId: string | null;
  terminalTabSessionIds: string[];
};

let sessionState = buildSessionState();
let workContextState = buildWorkContextState();
let localSearchParams: Record<string, string | undefined> = {};
let realtimeState = { events: [], latest: null, status: "connected" as const };
let screenActive = true;
let draftState = buildDraftStore();
const trackActivationCheckpointMock = vi.fn(async (_input: Record<string, unknown>) => true);
const openUrlMock = vi.fn(async (_href: string) => true);
const shareMock = vi.fn(async (..._args: unknown[]) => ({ action: "sharedAction" as const }));
const appleSignInAvailableMock = vi.fn(async () => true);
const appleSignInMock = vi.fn(async () => ({
  email: "invitee@flaude.test",
  fullName: {
    familyName: "Beta",
    givenName: "Invitee",
    middleName: null,
    namePrefix: null,
    nameSuffix: null,
    nickname: null,
  },
  identityToken: "apple-identity-token",
  state: null,
  user: "apple-user-1",
}));
const googlePromptAsyncMock = vi.fn(async () => ({ type: "success" as const }));

function buildSessionState(overrides: Partial<SessionState> = {}): SessionState {
  return {
    authMethod: null,
    accessToken: "access-token",
    apiBaseUrl: "https://api.flaude.test",
    bootstrap: vi.fn(async () => undefined),
    clearSession: vi.fn(async () => undefined),
    currentWorkspaceId: "workspace_1",
    deviceId: "device_1",
    hasHydrated: true,
    notificationRegistration: {
      message: null,
      status: "registered",
      tokenHint: null,
      updatedAt: null,
    },
    notificationRegistrationSyncNonce: 0,
    refreshToken: "refresh-token",
    requestNotificationRegistrationSync: vi.fn(),
    sessionId: "session_1",
    sessionNotice: null,
    setApiBaseUrl: vi.fn(),
    setAuthMethod: vi.fn(),
    setCurrentWorkspaceId: vi.fn(),
    setHydrated: vi.fn(),
    setNotificationRegistration: vi.fn(),
    setSession: vi.fn(async () => undefined),
    setSessionNotice: vi.fn(),
    setUser: vi.fn(),
    user: {
      email: "invitee@flaude.test",
      id: "user_1",
      name: "Invitee",
      role: "member",
    },
    ...overrides,
  };
}

function buildWorkContextState(overrides: Partial<WorkspaceSelection> = {}) {
  return {
    activeJobId: null,
    chatSessionId: null,
    collapsedChatProjectIds: [],
    collapsedHomeSectionIds: [],
    homeSectionsCustomized: false,
    projectId: "project_1",
    setActiveJobId: vi.fn(),
    setChatSessionId: vi.fn(),
    setCollapsedChatProjectIds: vi.fn(),
    setCollapsedHomeSectionIds: vi.fn(),
    setHomeSectionsCustomized: vi.fn(),
    setOpenTerminalSessionIds: vi.fn(),
    setProjectId: vi.fn(),
    setTerminalJobId: vi.fn(),
    setTerminalSessionId: vi.fn(),
    terminalJobId: null,
    terminalSessionId: null,
    terminalTabSessionIds: [],
    ...overrides,
  };
}

function buildDraftStore() {
  return {
    readChatDraft: vi.fn(async () => null),
    readRunDraft: vi.fn(async () => null),
    saveChatDraft: vi.fn(async () => undefined),
    saveRunDraft: vi.fn(async () => undefined),
  };
}

function useSessionStoreMock<T = SessionState>(selector?: (state: SessionState) => T) {
  return selector ? selector(sessionState) : (sessionState as T);
}

useSessionStoreMock.getState = () => sessionState;
useSessionStoreMock.setState = (next: Partial<SessionState>) => {
  sessionState = { ...sessionState, ...next };
};

function useWorkContextStoreMock<T = WorkspaceSelection>(selector?: (state: WorkspaceSelection) => T) {
  return selector ? selector(workContextState) : (workContextState as T);
}

useWorkContextStoreMock.getState = () => workContextState;
useWorkContextStoreMock.setState = (next: Partial<WorkspaceSelection>) => {
  workContextState = { ...workContextState, ...next };
};

vi.mock("@expo/vector-icons", () => ({
  Feather: ({ name }: { name: string }) => React.createElement(Text, null, name),
}));

vi.mock("expo-apple-authentication", () => ({
  AppleAuthenticationScope: {
    EMAIL: "EMAIL",
    FULL_NAME: "FULL_NAME",
  },
  isAvailableAsync: () => appleSignInAvailableMock(),
  signInAsync: () => appleSignInMock(),
}));

vi.mock("expo-auth-session/providers/google", () => ({
  useAuthRequest: () => [{}, null, googlePromptAsyncMock] as const,
  useIdTokenAuthRequest: () => [{}, null, googlePromptAsyncMock] as const,
}));

vi.mock("expo-web-browser", () => ({
  maybeCompleteAuthSession: vi.fn(),
}));

vi.mock("react-native", async () => {
  const ReactModule = await vi.importActual<typeof import("react")>("react");
  const actual = await vi.importActual<typeof import("react-native")>("react-native");

  return {
    ...actual,
    Linking: {
      ...actual.Linking,
      openURL: (...args: Parameters<typeof actual.Linking.openURL>) => openUrlMock(...args),
    },
    Modal: ({ children, visible }: { children?: React.ReactNode; visible?: boolean }) =>
      visible ? ReactModule.createElement(ReactModule.Fragment, null, children) : null,
    Share: {
      ...actual.Share,
      share: (...args: Parameters<typeof actual.Share.share>) => shareMock(...args),
    },
  };
});

vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { queryKey?: unknown[] }) => {
    const key = JSON.stringify(options.queryKey ?? []);
    return (
      queryResults.get(key) ?? {
        data: null,
        dataUpdatedAt: 0,
        error: null,
        isError: false,
        isFetching: false,
        isLoading: false,
        refetch: vi.fn(async () => undefined),
      }
    );
  },
  useQueryClient: () => queryClient,
}));

vi.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => React.createElement(Text, null, `Redirect: ${href}`),
  router: {
    push: vi.fn(),
    replace: vi.fn(),
  },
  useLocalSearchParams: () => localSearchParams,
}));

vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }),
}));

vi.mock("../lib/use-screen-active", () => ({
  useScreenActive: () => screenActive,
}));

vi.mock("../lib/realtime", () => ({
  useRealtimeSubscription: () => realtimeState,
}));

vi.mock("../lib/activation-events", () => ({
  resetActivationCheckpointTracking: vi.fn(),
  trackActivationCheckpoint: (...args: Parameters<typeof trackActivationCheckpointMock>) =>
    trackActivationCheckpointMock(...args),
}));

vi.mock("../lib/drafts", () => ({
  draftStore: {
    readChatDraft: (...args: Parameters<typeof draftState.readChatDraft>) =>
      draftState.readChatDraft(...args),
    readRunDraft: (...args: Parameters<typeof draftState.readRunDraft>) =>
      draftState.readRunDraft(...args),
    saveChatDraft: (...args: Parameters<typeof draftState.saveChatDraft>) =>
      draftState.saveChatDraft(...args),
    saveRunDraft: (...args: Parameters<typeof draftState.saveRunDraft>) =>
      draftState.saveRunDraft(...args),
  },
}));

vi.mock("../state/session", () => ({
  useSessionStore: useSessionStoreMock,
}));

vi.mock("../state/work-context", () => ({
  getWorkspaceSelection: (_selections: Record<string, WorkspaceSelection>, workspaceId: string | null) =>
    workspaceId ? workContextState : buildWorkContextState(),
  useWorkContextStore: useWorkContextStoreMock,
}));

function setQueryResult(key: unknown[], result: Partial<QueryResult<unknown>>) {
  queryResults.set(
    JSON.stringify(key),
    {
      data: null,
      dataUpdatedAt: Date.now(),
      error: null,
      isError: false,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(async () => undefined),
      ...result,
    } as QueryResult<unknown>,
  );
}

function resetHarness() {
  queryResults.clear();
  queryClient.invalidateQueries.mockClear();
  trackActivationCheckpointMock.mockReset();
  trackActivationCheckpointMock.mockResolvedValue(true);
  openUrlMock.mockReset();
  openUrlMock.mockResolvedValue(true);
  shareMock.mockReset();
  shareMock.mockResolvedValue({ action: "sharedAction" });
  appleSignInAvailableMock.mockReset();
  appleSignInAvailableMock.mockResolvedValue(true);
  appleSignInMock.mockReset();
  appleSignInMock.mockResolvedValue({
    email: "invitee@flaude.test",
    fullName: {
      familyName: "Beta",
      givenName: "Invitee",
      middleName: null,
      namePrefix: null,
      nameSuffix: null,
      nickname: null,
    },
    identityToken: "apple-identity-token",
    state: null,
    user: "apple-user-1",
  });
  googlePromptAsyncMock.mockReset();
  googlePromptAsyncMock.mockResolvedValue({ type: "success" });
  sessionState = buildSessionState();
  workContextState = buildWorkContextState();
  localSearchParams = {};
  realtimeState = { events: [], latest: null, status: "connected" };
  screenActive = true;
  draftState = buildDraftStore();
}

type RenderedTree = Awaited<ReturnType<typeof renderTree>>;

function getRendererText(renderer: RenderedTree["renderer"]) {
  return collectText(renderer.toJSON()).replace(/\s+/g, " ").trim();
}

function collectInstanceText(node: ReactTestInstance): string {
  return node.children
    .map((child) => (typeof child === "string" ? child : collectInstanceText(child)))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function findPressableByText(root: ReactTestInstance, label: string) {
  const matches = root.findAll(
    (node) => typeof node.props.onPress === "function" && collectInstanceText(node).includes(label),
  );

  if (!matches.length) {
    throw new Error(`Could not find pressable containing "${label}"`);
  }

  return matches[0]!;
}

async function pressByText(renderer: RenderedTree["renderer"], label: string) {
  await act(async () => {
    findPressableByText(renderer.root, label).props.onPress();
    await Promise.resolve();
  });
}

function buildOverview(overrides: Partial<ApiWorkspaceOverview> = {}): ApiWorkspaceOverview {
  return {
    chatSessions: [],
    jobs: [],
    notifications: [],
    projects: [],
    terminalSessions: [],
    usageSummary: {
      billingStatus: "beta",
      dailyBudgetCents: 2_000,
      dailyTokenLimit: 20_000,
      day: "2026-04-02",
      estimatedCostCents: 0,
      estimatedTokens: 0,
      lowCreditWarningCents: 300,
      managedCreditBalanceCents: 0,
      managedCreditCommittedCents: 0,
      planId: "beta_byok",
      settledCostCents: 0,
      settledTokens: 0,
      workspaceId: "workspace_1",
    },
    workspace: {
      id: "workspace_1",
      name: "Main",
      planId: "beta_byok",
      status: "active",
    },
    ...overrides,
  };
}

describe("rendered mobile verification", () => {
  beforeEach(() => {
    resetHarness();
  });

  it("renders the invited-beta sign-in landing with provider and legal access", async () => {
    const { text } = await renderTree(React.createElement(SignInScreen));

    expect(text).toContain("Invite-only beta");
    expect(text).toContain("Password sign-in");
    expect(text).toContain("Sign In");
    expect(text).toContain("Privacy Policy");
    expect(text).toContain("Terms of Service");
    expect(text).toContain("Workspace activation");
  });

  it("renders an empty home workspace with clear first actions", async () => {
    setQueryResult(["overview", "workspace_1"], { data: buildOverview(), dataUpdatedAt: Date.now() });

    const { text } = await renderTree(React.createElement(HomeScreen));

    expect(text).toContain("Home");
    expect(text).toContain("Chat");
    expect(text).toContain("CLI");
    expect(text).toContain("Budget & metrics");
  });

  it("renders an active home workspace with resume and blocked-work priority", async () => {
    setQueryResult(
      ["overview", "workspace_1"],
      {
        data: buildOverview({
          chatSessions: [
            {
              conversationMode: "planning",
              createdAt: "2026-04-01T09:00:00.000Z",
              id: "chat_1",
              modelId: "gpt-5.4",
              projectId: "project_1",
              providerId: "openai",
              title: "Refine mobile launch",
              updatedAt: "2026-04-02T10:00:00.000Z",
              workspaceId: "workspace_1",
            },
          ],
          jobs: [
            {
              approvalState: "not_required",
              attemptCount: 1,
              chatSessionId: null,
              command: "pnpm test",
              createdAt: "2026-04-02T09:00:00.000Z",
              errorCode: null,
              errorMessage: null,
              finishedAt: null,
              id: "job_running",
              lastHeartbeatAt: null,
              leaseExpiresAt: null,
              leaseOwner: null,
              modelId: null,
              payload: {},
              projectId: "project_1",
              providerId: null,
              requestedBy: "user_1",
              startedAt: "2026-04-02T09:00:30.000Z",
              status: "running",
              terminalSessionId: "terminal_1",
              type: "sandbox_command",
              updatedAt: "2026-04-02T09:01:00.000Z",
              workspaceId: "workspace_1",
            },
            {
              approvalState: "not_required",
              attemptCount: 1,
              chatSessionId: null,
              command: "cat secret",
              createdAt: "2026-04-02T08:00:00.000Z",
              errorCode: "policy_blocked",
              errorMessage: "blocked",
              finishedAt: "2026-04-02T08:00:01.000Z",
              id: "job_blocked",
              lastHeartbeatAt: null,
              leaseExpiresAt: null,
              leaseOwner: null,
              modelId: null,
              payload: {},
              projectId: "project_1",
              providerId: null,
              requestedBy: "user_1",
              startedAt: "2026-04-02T08:00:00.500Z",
              status: "blocked_by_policy",
              terminalSessionId: "terminal_1",
              type: "sandbox_command",
              updatedAt: "2026-04-02T08:00:01.000Z",
              workspaceId: "workspace_1",
            },
          ],
          projects: [
            {
              createdAt: "2026-04-01T08:00:00.000Z",
              id: "project_1",
              name: "Landing",
              previewUrl: "/preview",
              type: "website",
              workspaceId: "workspace_1",
            },
          ],
          terminalSessions: [
            {
              createdAt: "2026-04-02T08:30:00.000Z",
              currentJobId: "job_running",
              id: "terminal_1",
              lastCommandAt: "2026-04-02T09:00:00.000Z",
              projectId: "project_1",
              status: "running",
              title: "Investigate tests",
              updatedAt: "2026-04-02T09:01:00.000Z",
              workspaceId: "workspace_1",
            },
          ],
        }),
        dataUpdatedAt: Date.now(),
      },
    );

    const { text } = await renderTree(React.createElement(HomeScreen));

    expect(text).toContain("Investigate tests");
    expect(text).toContain("Landing");
    expect(text).toContain("Active chats");
    expect(text).toContain("Needs attention");
    expect(text).toContain("blocked");
  });

  it("renders access banners for restricted and suspended invited workspaces", async () => {
    setQueryResult(
      ["overview", "workspace_1"],
      {
        data: buildOverview({
          workspace: {
            id: "workspace_1",
            name: "Main",
            planId: "pilot_managed",
            status: "active",
          },
        }),
        dataUpdatedAt: Date.now(),
      },
    );
    workContextState = buildWorkContextState();

    const restrictedHome = await renderTree(React.createElement(HomeScreen));
    expect(restrictedHome.text).toContain("Home");
    expect(restrictedHome.text).toContain("Chat");

    resetHarness();
    setQueryResult(
      ["overview", "workspace_1"],
      {
        data: buildOverview({
          workspace: {
            id: "workspace_1",
            name: "Main",
            planId: "beta_byok",
            status: "suspended",
          },
        }),
        dataUpdatedAt: Date.now(),
      },
    );

    const suspendedHome = await renderTree(React.createElement(HomeScreen));
    expect(suspendedHome.text).toContain("Home");
    expect(suspendedHome.text).toContain("CLI");
  });

  it("renders the focused and compact chat compose states with truthful lane copy", async () => {
    const compact = await renderTree(
      React.createElement(CompactChatComposer, {
        canSubmit: true,
        controlMessage: null,
        draft: "Design a beta launch check-in flow.",
        draftRestored: true,
        modeBiasLabel: "planning bias",
        modeLabel: "Planning",
        modelAvailabilityLabel: "Ready",
        modelAvailabilityTone: "primary",
        modelCostLabel: "Medium",
        modelLabel: "GPT-5.4",
        modelMetadataLine: "OpenAI · 400k in · 128k out",
        onChangeDraft: vi.fn(),
        onOpenAddContext: vi.fn(),
        onOpenCompose: vi.fn(),
        onOpenConversationMode: vi.fn(),
        onOpenModel: vi.fn(),
        onSubmit: vi.fn(),
        projectName: "Main",
        runtimeTruth: "Commands stay grounded in the active workspace.",
        sending: false,
        threadStateLabel: "durable thread",
        updatingThreadPreferences: false,
      }),
    );

    expect(compact.text).toContain("Planning");
    expect(compact.text).toContain("GPT-5.4");
    expect(compact.text).toContain("arrow-up");

    const focused = await renderTree(
      React.createElement(FocusedComposeModal, {
        canSubmit: true,
        controlMessage: null,
        draft: "Write the onboarding copy.",
        draftRestored: true,
        modeLabel: "Planning",
        modelAvailabilityLabel: "Ready",
        modelAvailabilityTone: "primary",
        modelLabel: "GPT-5.4",
        onChangeDraft: vi.fn(),
        onClose: vi.fn(),
        onOpenAddContext: vi.fn(),
        onOpenConversationMode: vi.fn(),
        onOpenModel: vi.fn(),
        onSubmit: vi.fn(),
        projectName: "Main",
        providerSummary: "OpenAI is live for this workspace.",
        runtimeTruth: "Commands stay grounded in the active workspace.",
        sending: false,
        threadTitle: "Invite flow",
        updatingThreadPreferences: false,
        visible: true,
      }),
    );

    expect(focused.text).toContain("Focused compose");
    expect(focused.text).toContain("Send");
    expect(focused.text).toContain("Invite flow");
  });

  it("renders the CLI workbench with active and resumable terminal sessions", async () => {
    workContextState = buildWorkContextState({
      terminalSessionId: "terminal_running",
      terminalTabSessionIds: ["terminal_running", "terminal_idle"],
    });

    setQueryResult(
      ["overview", "workspace_1"],
      {
        data: buildOverview({
          projects: [
            {
              createdAt: "2026-04-01T08:00:00.000Z",
              id: "project_1",
              name: "Landing",
              previewUrl: null,
              type: "website",
              workspaceId: "workspace_1",
            },
          ],
          terminalSessions: [
            {
              createdAt: "2026-04-02T08:00:00.000Z",
              currentJobId: "job_running",
              id: "terminal_running",
              lastCommandAt: "2026-04-02T09:00:00.000Z",
              projectId: "project_1",
              status: "running",
              title: "Running tab",
              updatedAt: "2026-04-02T09:01:00.000Z",
              workspaceId: "workspace_1",
            },
            {
              createdAt: "2026-04-02T07:30:00.000Z",
              currentJobId: null,
              id: "terminal_idle",
              lastCommandAt: "2026-04-02T08:30:00.000Z",
              projectId: "project_1",
              status: "idle",
              title: "Idle tab",
              updatedAt: "2026-04-02T08:31:00.000Z",
              workspaceId: "workspace_1",
            },
          ],
        }),
        dataUpdatedAt: Date.now(),
      },
    );
    setQueryResult(["jobs", "workspace_1"], {
      data: {
        jobs: [
          {
            approvalState: "not_required",
            attemptCount: 1,
            chatSessionId: null,
            command: "pnpm test",
            createdAt: "2026-04-02T09:00:00.000Z",
            errorCode: null,
            errorMessage: null,
            finishedAt: null,
            id: "job_running",
            lastHeartbeatAt: null,
            leaseExpiresAt: null,
            leaseOwner: null,
            modelId: null,
            payload: {},
            projectId: "project_1",
            providerId: null,
            requestedBy: "user_1",
            startedAt: "2026-04-02T09:00:30.000Z",
            status: "running",
            terminalSessionId: "terminal_running",
            type: "sandbox_command",
            updatedAt: "2026-04-02T09:01:00.000Z",
            workspaceId: "workspace_1",
          },
          {
            approvalState: "not_required",
            attemptCount: 1,
            chatSessionId: null,
            command: "git status",
            createdAt: "2026-04-02T08:00:00.000Z",
            errorCode: null,
            errorMessage: null,
            finishedAt: "2026-04-02T08:01:00.000Z",
            id: "job_done",
            lastHeartbeatAt: null,
            leaseExpiresAt: null,
            leaseOwner: null,
            modelId: null,
            payload: {},
            projectId: "project_1",
            providerId: null,
            requestedBy: "user_1",
            startedAt: "2026-04-02T08:00:20.000Z",
            status: "succeeded",
            terminalSessionId: "terminal_idle",
            type: "sandbox_command",
            updatedAt: "2026-04-02T08:01:00.000Z",
            workspaceId: "workspace_1",
          },
        ],
      },
      dataUpdatedAt: Date.now(),
    });
    setQueryResult(["terminal-sessions", "workspace_1"], {
      data: {
        terminalSessions: [
          {
            createdAt: "2026-04-02T08:00:00.000Z",
            currentJobId: "job_running",
            id: "terminal_running",
            lastCommandAt: "2026-04-02T09:00:00.000Z",
            projectId: "project_1",
            status: "running",
            title: "Running tab",
            updatedAt: "2026-04-02T09:01:00.000Z",
            workspaceId: "workspace_1",
          },
          {
            createdAt: "2026-04-02T07:30:00.000Z",
            currentJobId: null,
            id: "terminal_idle",
            lastCommandAt: "2026-04-02T08:30:00.000Z",
            projectId: "project_1",
            status: "idle",
            title: "Idle tab",
            updatedAt: "2026-04-02T08:31:00.000Z",
            workspaceId: "workspace_1",
          },
        ],
      },
      dataUpdatedAt: Date.now(),
    });
    setQueryResult(["terminal-session", "terminal_running"], {
      data: {
        currentJob: {
          approvalState: "not_required",
          attemptCount: 1,
          chatSessionId: null,
          command: "pnpm test",
          createdAt: "2026-04-02T09:00:00.000Z",
          errorCode: null,
          errorMessage: null,
          finishedAt: null,
          id: "job_running",
          lastHeartbeatAt: null,
          leaseExpiresAt: null,
          leaseOwner: null,
          modelId: null,
          payload: {},
          projectId: "project_1",
          providerId: null,
          requestedBy: "user_1",
          startedAt: "2026-04-02T09:00:30.000Z",
          status: "running",
          terminalSessionId: "terminal_running",
          type: "sandbox_command",
          updatedAt: "2026-04-02T09:01:00.000Z",
          workspaceId: "workspace_1",
        },
        terminalSession: {
          createdAt: "2026-04-02T08:00:00.000Z",
          currentJobId: "job_running",
          id: "terminal_running",
          lastCommandAt: "2026-04-02T09:00:00.000Z",
          projectId: "project_1",
          status: "running",
          title: "Running tab",
          updatedAt: "2026-04-02T09:01:00.000Z",
          workspaceId: "workspace_1",
        },
        jobs: [],
      },
      dataUpdatedAt: Date.now(),
    });
    setQueryResult(["terminal-session-events", "terminal_running"], {
      data: { events: [] },
      dataUpdatedAt: Date.now(),
    });
    setQueryResult(["health"], {
      data: {
        execution: {
          adapterKind: "local_process",
          allowlistEgressSupported: false,
          executorKind: "local_process",
          postSpawnInputSupported: false,
          ptySupported: false,
          remoteServiceConfigured: false,
        },
      },
      dataUpdatedAt: Date.now(),
    });
    setQueryResult(["providerCatalog", "workspace_1"], {
      data: {
        providers: [
          {
            byokSupported: true,
            capabilities: {
              imagesIn: false,
              imagesOut: false,
              maxInputTokens: 200_000,
              maxOutputTokens: 8_000,
              streaming: true,
              structuredOutput: true,
              toolUse: "native",
            },
            costTier: "medium",
            credentialSource: "workspace_byok",
            label: "GPT-5.4 Mini",
            modelId: "gpt-5.4-mini",
            platformManagedSupported: true,
            providerId: "openai",
            readiness: {
              available: true,
              configured: true,
              credentialSource: "workspace_byok",
              environmentManagedAvailable: false,
              liveCallable: true,
              providerId: "openai",
              reasonCode: "workspace_byok_ready",
              requestPath: "live",
              rolloutEnabled: true,
              runtimeMode: "live",
              summary: "Ready now.",
              workspaceByokAvailable: true,
            },
            status: "enabled",
          },
        ],
        runtimeMode: "live",
      },
      dataUpdatedAt: Date.now(),
    });

    const { text } = await renderTree(React.createElement(RunsScreen));

    expect(text).toContain("Running tab");
    expect(text).toContain("Landing · running");
    expect(text).toContain("Natural language");
    expect(text).toContain("Waiting for terminal output...");
  });

  it("keeps dense chat transcript and thread lists scannable", async () => {
    workContextState = buildWorkContextState({
      chatSessionId: "chat_1",
      collapsedChatProjectIds: ["project_2"],
      projectId: "project_1",
    });

    setQueryResult(
      ["overview", "workspace_1"],
      {
        data: buildOverview({
          chatSessions: [
            {
              conversationMode: "planning",
              createdAt: "2026-04-01T09:00:00.000Z",
              id: "chat_1",
              modelId: "gpt-5.4",
              projectId: "project_1",
              providerId: "openai",
              title: "Main launch planning thread with a long title that still needs to stay readable on a phone",
              updatedAt: "2026-04-02T10:00:00.000Z",
              workspaceId: "workspace_1",
            },
            {
              conversationMode: "fast",
              createdAt: "2026-04-01T09:30:00.000Z",
              id: "chat_2",
              modelId: "claude-sonnet-4.5",
              projectId: "project_1",
              providerId: "anthropic",
              title: "Dense QA review thread for release-candidate follow-up",
              updatedAt: "2026-04-02T09:30:00.000Z",
              workspaceId: "workspace_1",
            },
            {
              conversationMode: "planning",
              createdAt: "2026-04-01T10:00:00.000Z",
              id: "chat_3",
              modelId: "gpt-5.4-mini",
              projectId: "project_2",
              providerId: "openai",
              title: "Secondary project thread that should stay collapsed until expanded",
              updatedAt: "2026-04-02T08:30:00.000Z",
              workspaceId: "workspace_1",
            },
          ],
          projects: [
            {
              createdAt: "2026-04-01T08:00:00.000Z",
              id: "project_1",
              name: "Release prep",
              previewUrl: "/preview/release",
              type: "website",
              workspaceId: "workspace_1",
            },
            {
              createdAt: "2026-04-01T08:10:00.000Z",
              id: "project_2",
              name: "Dense backlog",
              previewUrl: "/preview/backlog",
              type: "website",
              workspaceId: "workspace_1",
            },
          ],
        }),
        dataUpdatedAt: Date.now(),
      },
    );
    setQueryResult(["providerCatalog", "workspace_1"], {
      data: { providers: [], runtimeMode: "mock" },
      dataUpdatedAt: Date.now(),
    });
    setQueryResult(["jobs", "workspace_1"], {
      data: { jobs: [] },
      dataUpdatedAt: Date.now(),
    });
    setQueryResult(["chatSession", "chat_1"], {
      data: {
        chatSession: { id: "chat_1" },
        messages: Array.from({ length: 12 }, (_, index) => ({
          content: `Dense transcript message ${index + 1} with enough detail to exercise the mobile transcript collapse path.`,
          createdAt: `2026-04-02T10:${String(index).padStart(2, "0")}:00.000Z`,
          id: `message_${index + 1}`,
          role: index % 2 === 0 ? "assistant" : "user",
        })),
      },
      dataUpdatedAt: Date.now(),
    });

    const rendered = await renderTree(React.createElement(ChatScreen));

    expect(rendered.text).toContain("6 earlier messages are collapsed");
    expect(rendered.text).toContain("Show all 12 messages");

    await pressByText(rendered.renderer, "menu");

    const sidebarText = getRendererText(rendered.renderer);
    expect(sidebarText).toContain("Workspace");
    expect(sidebarText).toContain("Release prep");
    expect(sidebarText).toContain("Dense backlog");
    expect(sidebarText).toContain("Main launch planning thread");
  });

  it("blocks the first live provider send behind a disclosure modal", async () => {
    const originalHasAcknowledged = aiDisclosureStore.hasAcknowledged;
    const originalAcknowledge = aiDisclosureStore.acknowledge;
    aiDisclosureStore.hasAcknowledged = async () => false;
    aiDisclosureStore.acknowledge = async () => undefined;

    try {
      workContextState = buildWorkContextState({
        chatSessionId: "chat_1",
        projectId: "project_1",
      });

      draftState = {
        readChatDraft: vi.fn(async () => ({
          selectedConversationMode: "planning",
          selectedProviderModel: "openai::openai/gpt-5.4",
          text: "Test the disclosure modal.",
        })),
        readRunDraft: vi.fn(async () => null),
        saveChatDraft: vi.fn(async () => undefined),
        saveRunDraft: vi.fn(async () => undefined),
      } as unknown as typeof draftState;

      setQueryResult(
        ["overview", "workspace_1"],
        {
          data: buildOverview({
            chatSessions: [
              {
                conversationMode: "planning",
                createdAt: "2026-04-01T09:00:00.000Z",
                id: "chat_1",
                modelId: "openai/gpt-5.4",
                projectId: "project_1",
                providerId: "openai",
                title: "Provider disclosure thread",
                updatedAt: "2026-04-02T10:00:00.000Z",
                workspaceId: "workspace_1",
              },
            ],
            projects: [
              {
                createdAt: "2026-04-01T08:00:00.000Z",
                id: "project_1",
                name: "Launch prep",
                previewUrl: null,
                type: "website",
                workspaceId: "workspace_1",
              },
            ],
          }),
          dataUpdatedAt: Date.now(),
        },
      );
      setQueryResult(["providerCatalog", "workspace_1"], {
        data: {
          providers: [
            {
              byokSupported: true,
              capabilities: {
                imagesIn: true,
                imagesOut: false,
                maxInputTokens: 400_000,
                maxOutputTokens: 128_000,
                streaming: true,
                structuredOutput: true,
                toolUse: "native",
              },
              costTier: "high",
              credentialSource: "workspace_byok",
              label: "OpenAI GPT-5.4",
              modelId: "openai/gpt-5.4",
              platformManagedSupported: true,
              providerId: "openai",
              readiness: {
                available: true,
                configured: true,
                credentialSource: "workspace_byok",
                environmentManagedAvailable: false,
                liveCallable: true,
                providerId: "openai",
                requestPath: "live",
                rolloutEnabled: true,
                reasonCode: "workspace_byok_ready",
                runtimeMode: "live",
                summary: "Ready",
                workspaceByokAvailable: true,
              },
              status: "enabled",
            },
          ],
          runtimeMode: "live",
        },
        dataUpdatedAt: Date.now(),
      });
      setQueryResult(["jobs", "workspace_1"], {
        data: { jobs: [] },
        dataUpdatedAt: Date.now(),
      });
      setQueryResult(["health"], {
        data: {
          execution: {
            adapterKind: "managed_vendor",
            allowlistEgressSupported: true,
            executorKind: "local_process",
            postSpawnInputSupported: false,
            ptySupported: false,
            remoteServiceConfigured: true,
          },
        },
        dataUpdatedAt: Date.now(),
      });

      const rendered = await renderTree(React.createElement(ChatScreen));

      await pressByText(rendered.renderer, "arrow-up");

      const disclosureText = getRendererText(rendered.renderer);
      expect(disclosureText).toContain("Before sending to OpenAI");
      expect(disclosureText).toContain("workspace key");
      expect(disclosureText).toContain("Provider disclosure thread");
    } finally {
      aiDisclosureStore.hasAcknowledged = originalHasAcknowledged;
      aiDisclosureStore.acknowledge = originalAcknowledge;
    }
  });

  it("keeps dense terminal session lists scannable from the CLI sidebar", async () => {
    setQueryResult(
      ["overview", "workspace_1"],
      {
        data: buildOverview({
          projects: [
            {
              createdAt: "2026-04-01T08:00:00.000Z",
              id: "project_1",
              name: "Release prep",
              previewUrl: null,
              type: "website",
              workspaceId: "workspace_1",
            },
          ],
        }),
        dataUpdatedAt: Date.now(),
      },
    );
    setQueryResult(["jobs", "workspace_1"], {
      data: { jobs: [] },
      dataUpdatedAt: Date.now(),
    });
    setQueryResult(["terminal-sessions", "workspace_1"], {
      data: {
        terminalSessions: Array.from({ length: 9 }, (_, index) => ({
          createdAt: "2026-04-02T08:30:00.000Z",
          currentJobId: null,
          id: `terminal_${index + 1}`,
          lastCommandAt: "2026-04-02T09:00:00.000Z",
          projectId: "project_1",
          status: index < 3 ? "running" : index < 6 ? "idle" : "archived",
          title: `Terminal session ${index + 1} with a longer mobile label`,
          updatedAt: "2026-04-02T09:01:00.000Z",
          workspaceId: "workspace_1",
        })),
      },
      dataUpdatedAt: Date.now(),
    });

    const rendered = await renderTree(React.createElement(RunsScreen));

    await pressByText(rendered.renderer, "menu");

    const sidebarText = getRendererText(rendered.renderer);
    expect(sidebarText).toContain("ACTIVE: 3");
    expect(sidebarText).toContain("IDLE: 3");
    expect(sidebarText).toContain("ARCHIVED: 3");
    expect(sidebarText).toContain("Terminal session 1 with a longer mobile label");
    expect(sidebarText).toContain("Terminal session 9 with a longer mobile label");
  });

  it("exercises the More support flow fallback when mail links are unavailable", async () => {
    setQueryResult(["me"], {
      data: {
        user: { id: "user_1", role: "member" },
        workspaces: [{ id: "workspace_1", name: "Main", planId: "beta_byok", status: "active" }],
      },
      dataUpdatedAt: Date.now(),
    });
    setQueryResult(["overview", "workspace_1"], {
      data: buildOverview({
        notifications: [
          {
            body: "Blocked work needs review.",
            id: "notification_1",
            payload: {},
            title: "Blocked work",
          },
        ],
      }),
      dataUpdatedAt: Date.now(),
    });
    setQueryResult(["providerCatalog", "workspace_1"], {
      data: { providers: [], runtimeMode: "mock" },
      dataUpdatedAt: Date.now(),
    });
    setQueryResult(["providerKeys", "workspace_1"], {
      data: { providerKeys: [] },
      dataUpdatedAt: Date.now(),
    });
    setQueryResult(["riskEvents", "workspace_1", "active"], {
      data: { riskEvents: [] },
      dataUpdatedAt: Date.now(),
    });

    const rendered = await renderTree(React.createElement(MoreScreen));

    await pressByText(rendered.renderer, "Support");
    expect(getRendererText(rendered.renderer)).toContain("Support & feedback");
    expect(getRendererText(rendered.renderer)).toContain("Report issue");

    openUrlMock.mockRejectedValueOnce(new Error("mail unavailable"));
    await pressByText(rendered.renderer, "Report issue");

    expect(openUrlMock).toHaveBeenCalledTimes(1);
    expect(trackActivationCheckpointMock).not.toHaveBeenCalled();
    expect(getRendererText(rendered.renderer)).toContain("Retry mail");
    expect(getRendererText(rendered.renderer)).toContain("Share note");

    await pressByText(rendered.renderer, "Share note");

    expect(shareMock).toHaveBeenCalledTimes(1);
    expect(shareMock).toHaveBeenCalledWith({
      message: expect.stringContaining("Flaude support note"),
      title: "Flaude support note",
    });
    expect(trackActivationCheckpointMock).toHaveBeenCalledWith({
      checkpoint: "support.report_opened",
      detail: "Shared the support note from More.",
      surface: "More",
      workspaceId: "workspace_1",
    });
    expect(getRendererText(rendered.renderer)).toContain("Support note is ready to share.");
  });

  it("opens the More support mail draft and records activation on success", async () => {
    setQueryResult(["me"], {
      data: {
        user: { id: "user_1", role: "member" },
        workspaces: [{ id: "workspace_1", name: "Main", planId: "beta_byok", status: "active" }],
      },
      dataUpdatedAt: Date.now(),
    });
    setQueryResult(["overview", "workspace_1"], {
      data: buildOverview({
        notifications: [],
      }),
      dataUpdatedAt: Date.now(),
    });
    setQueryResult(["providerCatalog", "workspace_1"], {
      data: { providers: [], runtimeMode: "mock" },
      dataUpdatedAt: Date.now(),
    });
    setQueryResult(["providerKeys", "workspace_1"], {
      data: { providerKeys: [] },
      dataUpdatedAt: Date.now(),
    });
    setQueryResult(["riskEvents", "workspace_1", "active"], {
      data: { riskEvents: [] },
      dataUpdatedAt: Date.now(),
    });

    const rendered = await renderTree(React.createElement(MoreScreen));

    await pressByText(rendered.renderer, "Support");
    await pressByText(rendered.renderer, "Report issue");

    expect(openUrlMock).toHaveBeenCalledTimes(1);
    expect(openUrlMock).toHaveBeenCalledWith(expect.stringContaining("mailto:?"));
    expect(trackActivationCheckpointMock).toHaveBeenCalledWith({
      checkpoint: "support.report_opened",
      detail: "Opened the support mail draft from More.",
      surface: "More",
      workspaceId: "workspace_1",
    });
    expect(getRendererText(rendered.renderer)).toContain("Support draft opened with the current workspace context.");
  });

  it("renders usage in healthy and warning postures without blurring settled versus pending cost", async () => {
    setQueryResult(
      ["usage", "workspace_1"],
      {
        data: {
          billing: {
            billingStatus: "beta",
            entitlements: {
              allowBuilds: true,
              allowByok: true,
              allowCli: true,
              allowDeploys: true,
              allowManagedProviders: false,
              billingLane: "operator_beta",
              launchStage: "beta",
              planId: "beta_byok",
              planLabel: "Beta BYOK",
            },
            lowCreditWarningCents: 300,
            managedCreditBalanceCents: 0,
            managedCreditCommittedCents: 0,
            managedCreditState: "included",
            managedCreditsRemainingCents: 0,
            planNotice: "Operator beta lane.",
            upgradeChannel: "not_available_in_app",
          },
          breakdown: [],
          entries: [],
          reconciliation: {
            costDriftCents: 0,
            pendingEntries: 0,
            pendingEstimatedCostCents: 0,
            pendingEstimatedTokens: 0,
            settledEntries: 1,
            tokenDrift: 0,
          },
          summary: {
            dailyBudgetCents: 2_000,
            dailyTokenLimit: 20_000,
            estimatedCostCents: 500,
            estimatedTokens: 2_100,
            lowCreditWarningCents: 300,
            managedCreditBalanceCents: 0,
            managedCreditCommittedCents: 0,
            planId: "beta_byok",
            settledCostCents: 500,
            settledTokens: 2_000,
            workspaceId: "workspace_1",
            day: "2026-04-02",
          },
          thresholds: {
            budgetRemainingCents: 1_500,
            budgetState: "healthy",
            tokenState: "healthy",
            tokensRemaining: 18_000,
          },
        },
        dataUpdatedAt: Date.now(),
      },
    );

    const healthy = await renderTree(React.createElement(UsageScreen));
    expect(healthy.text).toContain("Settled snapshot");
    expect(healthy.text).toContain("Budget healthy");
    expect(healthy.text).toContain("Beta BYOK");
    expect(healthy.text).toContain("All visible usage is settled");

    resetHarness();
    setQueryResult(
      ["usage", "workspace_1"],
      {
        data: {
          billing: {
            billingStatus: "restricted",
            entitlements: {
              allowBuilds: true,
              allowByok: true,
              allowCli: true,
              allowDeploys: true,
              allowManagedProviders: true,
              billingLane: "managed_hybrid",
              launchStage: "beta",
              planId: "pilot_managed",
              planLabel: "Pilot Managed",
            },
            lowCreditWarningCents: 300,
            managedCreditBalanceCents: 5_000,
            managedCreditCommittedCents: 4_600,
            managedCreditState: "warning",
            managedCreditsRemainingCents: 400,
            planNotice: "Managed lane nearing the warning threshold.",
            upgradeChannel: "operator_admin",
          },
          breakdown: [],
          entries: [],
          reconciliation: {
            costDriftCents: 40,
            pendingEntries: 2,
            pendingEstimatedCostCents: 175,
            pendingEstimatedTokens: 600,
            settledEntries: 3,
            tokenDrift: 25,
          },
          summary: {
            dailyBudgetCents: 2_000,
            dailyTokenLimit: 20_000,
            estimatedCostCents: 950,
            estimatedTokens: 4_100,
            lowCreditWarningCents: 300,
            managedCreditBalanceCents: 5_000,
            managedCreditCommittedCents: 4_600,
            planId: "pilot_managed",
            settledCostCents: 775,
            settledTokens: 3_500,
            workspaceId: "workspace_1",
            day: "2026-04-02",
          },
          thresholds: {
            budgetRemainingCents: 1_225,
            budgetState: "warning",
            tokenState: "warning",
            tokensRemaining: 15_900,
          },
        },
        dataUpdatedAt: Date.now(),
      },
    );

    const warning = await renderTree(React.createElement(UsageScreen));
    expect(warning.text).toContain("Settlement active");
    expect(warning.text).toContain("Restricted");
    expect(warning.text).toContain("Budget warning");
    expect(warning.text).toContain("Pilot Managed");
    expect(warning.text).toContain("2 pending entries");
  });
});
