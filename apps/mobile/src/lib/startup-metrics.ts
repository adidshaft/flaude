import { create } from "zustand";

type StartupMark =
  | "tabs_layout_mounted"
  | "fonts_loaded"
  | "root_layout_mounted"
  | "root_layout_ready"
  | "session_bootstrap_complete";

type ScreenKey = "chat" | "home" | "inbox" | "more" | "project" | "runs" | "usage";

type ScreenFocusMetric = {
  firstFocusedAt: number | null;
  focusCount: number;
  lastFocusedAt: number | null;
};

type StartupMetricsState = {
  appStartedAt: number;
  marks: Partial<Record<StartupMark, number>>;
  screens: Partial<Record<ScreenKey, ScreenFocusMetric>>;
  mark: (mark: StartupMark, at?: number) => void;
  recordScreenFocus: (screen: ScreenKey, at?: number) => void;
};

export type StartupDiagnosticsSnapshot = {
  firstScreenFocusMs: Partial<Record<ScreenKey, number>>;
  focusCount: Partial<Record<ScreenKey, number>>;
  startupReadyMs: number | null;
  tabsMountedMs: number | null;
};

const appStartedAt = Date.now();

export function buildStartupDiagnosticsSnapshot(state: Pick<StartupMetricsState, "appStartedAt" | "marks" | "screens">) {
  const firstScreenFocusMs = Object.fromEntries(
    Object.entries(state.screens).flatMap(([screen, metrics]) =>
      metrics?.firstFocusedAt ? [[screen, metrics.firstFocusedAt - state.appStartedAt]] : [],
    ),
  ) as StartupDiagnosticsSnapshot["firstScreenFocusMs"];

  const focusCount = Object.fromEntries(
    Object.entries(state.screens).map(([screen, metrics]) => [screen, metrics?.focusCount ?? 0]),
  ) as StartupDiagnosticsSnapshot["focusCount"];

  return {
    firstScreenFocusMs,
    focusCount,
    startupReadyMs:
      state.marks.root_layout_ready && state.appStartedAt
        ? state.marks.root_layout_ready - state.appStartedAt
        : null,
    tabsMountedMs:
      state.marks.tabs_layout_mounted && state.appStartedAt
        ? state.marks.tabs_layout_mounted - state.appStartedAt
        : null,
  };
}

export const useStartupMetricsStore = create<StartupMetricsState>((set) => ({
  appStartedAt,
  marks: {},
  screens: {},
  mark: (mark, at = Date.now()) =>
    set((state) => ({
      marks: state.marks[mark] ? state.marks : { ...state.marks, [mark]: at },
    })),
  recordScreenFocus: (screen, at = Date.now()) =>
    set((state) => {
      const current = state.screens[screen] ?? {
        firstFocusedAt: null,
        focusCount: 0,
        lastFocusedAt: null,
      };

      return {
        screens: {
          ...state.screens,
          [screen]: {
            firstFocusedAt: current.firstFocusedAt ?? at,
            focusCount: current.focusCount + 1,
            lastFocusedAt: at,
          },
        },
      };
    }),
}));
