import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  createWorkspaceSelectionRecord,
  emptyWorkspaceSelection,
  type WorkspaceSelectionRecord,
} from "../lib/work-context";

type WorkContextState = {
  selectionsByWorkspace: Record<string, WorkspaceSelectionRecord>;
  clearWorkspaceSelection: (workspaceId: string) => void;
  setCollapsedChatProjectIds: (workspaceId: string, collapsedChatProjectIds: string[]) => void;
  setCollapsedHomeSectionIds: (workspaceId: string, collapsedHomeSectionIds: string[]) => void;
  setHomeSectionsCustomized: (workspaceId: string, homeSectionsCustomized: boolean) => void;
  setActiveJobId: (workspaceId: string, activeJobId: string | null) => void;
  setChatSessionId: (workspaceId: string, chatSessionId: string | null) => void;
  setOpenTerminalSessionIds: (workspaceId: string, terminalTabSessionIds: string[]) => void;
  setProjectId: (workspaceId: string, projectId: string | null) => void;
  setTerminalJobId: (workspaceId: string, terminalJobId: string | null) => void;
  setTerminalSessionId: (workspaceId: string, terminalSessionId: string | null) => void;
};

function updateWorkspaceSelection(
  state: WorkContextState,
  workspaceId: string,
  patch: Partial<WorkspaceSelectionRecord>,
) {
  const current = state.selectionsByWorkspace[workspaceId] ?? emptyWorkspaceSelection;
  return {
    selectionsByWorkspace: {
      ...state.selectionsByWorkspace,
      [workspaceId]: {
        ...current,
        ...patch,
      },
    },
  };
}

export function getWorkspaceSelection(
  selectionsByWorkspace: Record<string, WorkspaceSelectionRecord>,
  workspaceId: string | null | undefined,
) {
  if (!workspaceId) {
    return emptyWorkspaceSelection;
  }

  return selectionsByWorkspace[workspaceId] ?? emptyWorkspaceSelection;
}

export const useWorkContextStore = create<WorkContextState>()(
  persist(
    (set) => ({
      selectionsByWorkspace: {},
      clearWorkspaceSelection: (workspaceId) =>
        set((state) => {
          if (!state.selectionsByWorkspace[workspaceId]) {
            return state;
          }

          const nextSelections = { ...state.selectionsByWorkspace };
          delete nextSelections[workspaceId];
          return { selectionsByWorkspace: nextSelections };
        }),
      setCollapsedChatProjectIds: (workspaceId, collapsedChatProjectIds) =>
        set((state) => updateWorkspaceSelection(state, workspaceId, { collapsedChatProjectIds })),
      setCollapsedHomeSectionIds: (workspaceId, collapsedHomeSectionIds) =>
        set((state) => updateWorkspaceSelection(state, workspaceId, { collapsedHomeSectionIds })),
      setHomeSectionsCustomized: (workspaceId, homeSectionsCustomized) =>
        set((state) => updateWorkspaceSelection(state, workspaceId, { homeSectionsCustomized })),
      setActiveJobId: (workspaceId, activeJobId) =>
        set((state) => updateWorkspaceSelection(state, workspaceId, { activeJobId })),
      setChatSessionId: (workspaceId, chatSessionId) =>
        set((state) => updateWorkspaceSelection(state, workspaceId, { chatSessionId })),
      setOpenTerminalSessionIds: (workspaceId, terminalTabSessionIds) =>
        set((state) => updateWorkspaceSelection(state, workspaceId, { terminalTabSessionIds })),
      setProjectId: (workspaceId, projectId) =>
        set((state) => updateWorkspaceSelection(state, workspaceId, { projectId })),
      setTerminalJobId: (workspaceId, terminalJobId) =>
        set((state) => updateWorkspaceSelection(state, workspaceId, { terminalJobId })),
      setTerminalSessionId: (workspaceId, terminalSessionId) =>
        set((state) => updateWorkspaceSelection(state, workspaceId, { terminalSessionId })),
    }),
    {
      merge: (persistedState, currentState) => {
        const persistedSelections = (persistedState as { selectionsByWorkspace?: Record<string, Partial<WorkspaceSelectionRecord>> } | null)
          ?.selectionsByWorkspace;

        const normalizedSelections = Object.fromEntries(
          Object.entries(persistedSelections ?? {}).map(([workspaceId, selection]) => [
            workspaceId,
            createWorkspaceSelectionRecord(selection),
          ]),
        );

        return {
          ...currentState,
          selectionsByWorkspace: normalizedSelections,
        };
      },
      name: "flaude.work-context",
      partialize: (state) => ({
        selectionsByWorkspace: state.selectionsByWorkspace,
      }),
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
