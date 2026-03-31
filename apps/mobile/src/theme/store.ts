import { create } from "zustand";

export type ThemeMode = "light" | "dark" | "cypherpunk";

export interface ThemeTokens {
  mode: ThemeMode;
  background: string;
  card: string;
  cardSubtle: string;
  border: string;
  text: string;
  textMuted: string;
  textMono?: string;
  primaryButton: string;
  primaryButtonText: string;
  secondaryButton: string;
  secondaryButtonText: string;
  dangerButton: string;
  dangerButtonText: string;
  fontProse?: string;
  fontStrong?: string;
  fontMono: string;
  fontMonoStrong: string;
  // Specific semantic overrides
  pillDangerBg: string;
  pillDangerBorder: string;
  pillDangerText: string;
  pillNeutralBg: string;
  pillNeutralBorder: string;
  pillNeutralText: string;
  pillPrimaryBg: string;
  pillPrimaryBorder: string;
  pillPrimaryText: string;
  pillSuccessBg: string;
  pillSuccessBorder: string;
  pillSuccessText: string;
  pillWarningBg: string;
  pillWarningBorder: string;
  pillWarningText: string;
}

const lightTokens: ThemeTokens = {
  mode: "light",
  background: "#FAFAFA",
  card: "#FFFFFF",
  cardSubtle: "#F4F4F5",
  border: "#EAEAEA",
  text: "#111111",
  textMuted: "#666666",
  primaryButton: "#111111",
  primaryButtonText: "#FFFFFF",
  secondaryButton: "#F4F4F5",
  secondaryButtonText: "#111111",
  dangerButton: "#E53935",
  dangerButtonText: "#FFFFFF",
  fontProse: undefined,
  fontStrong: undefined,
  fontMono: "IBMPlexMono_400Regular",
  fontMonoStrong: "IBMPlexMono_600SemiBold",
  pillDangerBg: "#FEE2E2", pillDangerBorder: "#FCA5A5", pillDangerText: "#E53935",
  pillNeutralBg: "#F4F4F5", pillNeutralBorder: "#EAEAEA", pillNeutralText: "#666666",
  pillPrimaryBg: "#EFF6FF", pillPrimaryBorder: "#BFDBFE", pillPrimaryText: "#2563EB",
  pillSuccessBg: "#DCFCE7", pillSuccessBorder: "#86EFAC", pillSuccessText: "#16A34A",
  pillWarningBg: "#FEF3C7", pillWarningBorder: "#FDE68A", pillWarningText: "#D97706",
};

const darkTokens: ThemeTokens = {
  mode: "dark",
  background: "#09090B",
  card: "#18181B",
  cardSubtle: "#27272A",
  border: "#3F3F46",
  text: "#FAFAFA",
  textMuted: "#A1A1AA",
  primaryButton: "#FAFAFA",
  primaryButtonText: "#111111",
  secondaryButton: "#27272A",
  secondaryButtonText: "#FAFAFA",
  dangerButton: "#991B1B",
  dangerButtonText: "#FFFFFF",
  fontProse: undefined,
  fontStrong: undefined,
  fontMono: "IBMPlexMono_400Regular",
  fontMonoStrong: "IBMPlexMono_600SemiBold",
  pillDangerBg: "#7F1D1D", pillDangerBorder: "#991B1B", pillDangerText: "#FECACA",
  pillNeutralBg: "#27272A", pillNeutralBorder: "#3F3F46", pillNeutralText: "#A1A1AA",
  pillPrimaryBg: "#1E3A8A", pillPrimaryBorder: "#1D4ED8", pillPrimaryText: "#DBEAFE",
  pillSuccessBg: "#14532D", pillSuccessBorder: "#15803D", pillSuccessText: "#DCFCE7",
  pillWarningBg: "#78350F", pillWarningBorder: "#B45309", pillWarningText: "#FEF3C7",
};

const cypherpunkTokens: ThemeTokens = {
  mode: "cypherpunk",
  background: "#000000",
  card: "#020802", // Deep dark green tint
  cardSubtle: "#051105",
  border: "#00FF41",
  text: "#00FF41",
  textMuted: "#008F11",
  primaryButton: "#00FF41",
  primaryButtonText: "#000000",
  secondaryButton: "#003B00",
  secondaryButtonText: "#00FF41",
  dangerButton: "#FF003C",
  dangerButtonText: "#000000",
  fontProse: "IBMPlexMono_400Regular",
  fontStrong: "IBMPlexMono_600SemiBold",
  fontMono: "IBMPlexMono_400Regular",
  fontMonoStrong: "IBMPlexMono_600SemiBold",
  pillDangerBg: "#33000C", pillDangerBorder: "#FF003C", pillDangerText: "#FF003C",
  pillNeutralBg: "#001100", pillNeutralBorder: "#00FF41", pillNeutralText: "#00FF41",
  pillPrimaryBg: "#051105", pillPrimaryBorder: "#00FF41", pillPrimaryText: "#00FF41",
  pillSuccessBg: "#002200", pillSuccessBorder: "#00FF41", pillSuccessText: "#00FF41",
  pillWarningBg: "#332200", pillWarningBorder: "#FFB000", pillWarningText: "#FFB000",
};

interface ThemeState {
  mode: ThemeMode;
  tokens: ThemeTokens;
  setMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  mode: "light",
  tokens: lightTokens,
  setMode: (mode) => {
    switch(mode) {
      case "dark": return set({ mode, tokens: darkTokens });
      case "cypherpunk": return set({ mode, tokens: cypherpunkTokens });
      default: return set({ mode: "light", tokens: lightTokens });
    }
  },
  toggleTheme: () => {
    const current = get().mode;
    if (current === "light") get().setMode("dark");
    else if (current === "dark") get().setMode("cypherpunk");
    else get().setMode("light");
  }
}));
