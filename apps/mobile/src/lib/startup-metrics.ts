import { create } from "zustand";

type StartupMark =
  | "tabs_layout_mounted"
  | "fonts_loaded"
  | "root_layout_mounted"
  | "root_layout_ready"
  | "session_bootstrap_complete";

type ScreenKey = "chat" | "home" | "inbox" | "more" | "project" | "projects" | "terminal" | "usage";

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
  fontsLoadedMs: number | null;
  sessionBootstrapMs: number | null;
  startupReadyMs: number | null;
  tabsMountedMs: number | null;
};

type StartupTimingKey = "fonts_loaded" | "home_focus" | "runs_focus" | "session_bootstrap" | "startup_ready" | "tabs_mounted";

export type StartupTimingAssessment = {
  label: string;
  summary: string;
  tone: "danger" | "neutral" | "primary" | "success" | "warning";
};

const appStartedAt = Date.now();

const startupTimingThresholds: Record<
  StartupTimingKey,
  { calmMs: number; label: string; slowMs: number; summary: string; watchMs: number }
> = {
  fonts_loaded: {
    calmMs: 500,
    label: "Fonts",
    slowMs: 1_000,
    summary: "Inter should be ready before text settles into place.",
    watchMs: 750,
  },
  home_focus: {
    calmMs: 900,
    label: "Home focus",
    slowMs: 1_600,
    summary: "The first primary tab should feel immediate after launch.",
    watchMs: 1_200,
  },
  runs_focus: {
    calmMs: 1_300,
    label: "Runs focus",
    slowMs: 2_200,
    summary: "A second primary tab can land a little later, but still should not feel dragged out.",
    watchMs: 1_700,
  },
  session_bootstrap: {
    calmMs: 450,
    label: "Session",
    slowMs: 1_000,
    summary: "Persisted auth and workspace state should hydrate quickly.",
    watchMs: 700,
  },
  startup_ready: {
    calmMs: 1_200,
    label: "Ready",
    slowMs: 2_200,
    summary: "Hydrated state plus fonts should stay near a one-second launch on a healthy device.",
    watchMs: 1_700,
  },
  tabs_mounted: {
    calmMs: 350,
    label: "Router shell",
    slowMs: 900,
    summary: "The floating tab shell should mount before navigation chrome becomes noticeable.",
    watchMs: 550,
  },
};

export function assessStartupTiming(
  key: StartupTimingKey,
  durationMs: number | null | undefined,
): StartupTimingAssessment {
  const thresholds = startupTimingThresholds[key];

  if (durationMs === null || durationMs === undefined) {
    return {
      label: "pending",
      summary: `${thresholds.label} has not been measured yet on this session.`,
      tone: "neutral",
    };
  }

  if (durationMs <= thresholds.calmMs) {
    return {
      label: "calm",
      summary: thresholds.summary,
      tone: "success",
    };
  }

  if (durationMs <= thresholds.watchMs) {
    return {
      label: "watch",
      summary: `${thresholds.label} is still acceptable, but it is close to the next slowdown band.`,
      tone: "primary",
    };
  }

  if (durationMs <= thresholds.slowMs) {
    return {
      label: "slow",
      summary: `${thresholds.label} is landing later than the target budget and deserves another pass.`,
      tone: "warning",
    };
  }

  return {
    label: "hot",
    summary: `${thresholds.label} is materially above the target budget and should stay on the launch risk list.`,
    tone: "danger",
  };
}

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
    fontsLoadedMs:
      state.marks.fonts_loaded && state.appStartedAt ? state.marks.fonts_loaded - state.appStartedAt : null,
    sessionBootstrapMs:
      state.marks.session_bootstrap_complete && state.appStartedAt
        ? state.marks.session_bootstrap_complete - state.appStartedAt
        : null,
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
