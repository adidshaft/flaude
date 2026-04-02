import { create } from "zustand";

export type ThemeMode = "light" | "dark" | "cypherpunk" | "reader";

export interface ThemeTokens {
  mode: ThemeMode;
  background: string;
  card: string;
  cardSubtle: string;
  cardRaised: string;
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
  navBackground: string;
  navBorder: string;
  navActiveBg: string;
  navActiveText: string;
  navInactiveText: string;
  terminalBackground: string;
  terminalBorder: string;
  terminalText: string;
  terminalMuted: string;
  focusRing: string;
}

const lightTokens: ThemeTokens = {
  mode: "light",
  background: "#FAFAFA",
  card: "#FFFFFF",
  cardSubtle: "#F4F4F5",
  cardRaised: "#FFFFFF",
  border: "#E4E4E7",
  text: "#111111",
  textMuted: "#71717A",
  primaryButton: "#111111",
  primaryButtonText: "#FFFFFF",
  secondaryButton: "#F4F4F5",
  secondaryButtonText: "#111111",
  dangerButton: "#E53935",
  dangerButtonText: "#FFFFFF",
  fontProse: "Inter_400Regular",
  fontStrong: "Inter_600SemiBold",
  fontMono: "IBMPlexMono_400Regular",
  fontMonoStrong: "IBMPlexMono_600SemiBold",
  pillDangerBg: "#FEE2E2", pillDangerBorder: "#FCA5A5", pillDangerText: "#E53935",
  pillNeutralBg: "#F4F4F5", pillNeutralBorder: "#EAEAEA", pillNeutralText: "#666666",
  pillPrimaryBg: "#EFF6FF", pillPrimaryBorder: "#BFDBFE", pillPrimaryText: "#2563EB",
  pillSuccessBg: "#DCFCE7", pillSuccessBorder: "#86EFAC", pillSuccessText: "#16A34A",
  pillWarningBg: "#FEF3C7", pillWarningBorder: "#FDE68A", pillWarningText: "#D97706",
  navBackground: "#111111",
  navBorder: "#2A2A2A",
  navActiveBg: "#2F2F33",
  navActiveText: "#FFFFFF",
  navInactiveText: "#B8B8BC",
  terminalBackground: "#111111",
  terminalBorder: "#222222",
  terminalText: "#F4F4F5",
  terminalMuted: "#8D8D93",
  focusRing: "#2563EB",
};

const darkTokens: ThemeTokens = {
  mode: "dark",
  background: "#0C0C0F",
  card: "rgba(255,255,255,0.05)",
  cardSubtle: "rgba(255,255,255,0.04)",
  cardRaised: "rgba(255,255,255,0.07)",
  border: "rgba(255,255,255,0.10)",
  text: "#F0F0F5",
  textMuted: "#8E8E9A",
  primaryButton: "#F0F0F5",
  primaryButtonText: "#0C0C0F",
  secondaryButton: "rgba(255,255,255,0.08)",
  secondaryButtonText: "#F0F0F5",
  dangerButton: "#991B1B",
  dangerButtonText: "#FFFFFF",
  fontProse: "Inter_400Regular",
  fontStrong: "Inter_600SemiBold",
  fontMono: "IBMPlexMono_400Regular",
  fontMonoStrong: "IBMPlexMono_600SemiBold",
  pillDangerBg: "rgba(127,29,29,0.7)", pillDangerBorder: "rgba(153,27,27,0.8)", pillDangerText: "#FECACA",
  pillNeutralBg: "rgba(255,255,255,0.07)", pillNeutralBorder: "rgba(255,255,255,0.12)", pillNeutralText: "#9B9BAA",
  pillPrimaryBg: "rgba(30,58,138,0.6)", pillPrimaryBorder: "rgba(59,130,246,0.5)", pillPrimaryText: "#BFDBFE",
  pillSuccessBg: "rgba(20,83,45,0.6)", pillSuccessBorder: "rgba(22,163,74,0.5)", pillSuccessText: "#BBF7D0",
  pillWarningBg: "rgba(120,53,15,0.6)", pillWarningBorder: "rgba(217,119,6,0.5)", pillWarningText: "#FDE68A",
  navBackground: "rgba(22,22,28,0.82)",
  navBorder: "rgba(255,255,255,0.12)",
  navActiveBg: "rgba(255,255,255,0.12)",
  navActiveText: "#FFFFFF",
  navInactiveText: "rgba(255,255,255,0.38)",
  terminalBackground: "rgba(8,10,14,0.9)",
  terminalBorder: "rgba(255,255,255,0.08)",
  terminalText: "#E8E8F0",
  terminalMuted: "#6B6B7A",
  focusRing: "#60A5FA",
};

const cypherpunkTokens: ThemeTokens = {
  mode: "cypherpunk",
  background: "#000000",
  card: "#020802", // Deep dark green tint
  cardSubtle: "#051105",
  cardRaised: "#010601",
  border: "#00FF41",
  text: "#00FF41",
  textMuted: "#008F11",
  primaryButton: "#00FF41",
  primaryButtonText: "#000000",
  secondaryButton: "#003B00",
  secondaryButtonText: "#00FF41",
  dangerButton: "#FF003C",
  dangerButtonText: "#000000",
  fontProse: "Inter_400Regular",
  fontStrong: "Inter_600SemiBold",
  fontMono: "IBMPlexMono_400Regular",
  fontMonoStrong: "IBMPlexMono_600SemiBold",
  pillDangerBg: "#33000C", pillDangerBorder: "#FF003C", pillDangerText: "#FF003C",
  pillNeutralBg: "#001100", pillNeutralBorder: "#00FF41", pillNeutralText: "#00FF41",
  pillPrimaryBg: "#051105", pillPrimaryBorder: "#00FF41", pillPrimaryText: "#00FF41",
  pillSuccessBg: "#002200", pillSuccessBorder: "#00FF41", pillSuccessText: "#00FF41",
  pillWarningBg: "#332200", pillWarningBorder: "#FFB000", pillWarningText: "#FFB000",
  navBackground: "#000000",
  navBorder: "#00FF41",
  navActiveBg: "#003B00",
  navActiveText: "#00FF41",
  navInactiveText: "#008F11",
  terminalBackground: "#010701",
  terminalBorder: "#00FF41",
  terminalText: "#00FF41",
  terminalMuted: "#008F11",
  focusRing: "#00FF41",
};
const readerTokens: ThemeTokens = {
  mode: "reader",
  background: "#F5F0E8",
  card: "rgba(255,252,245,0.85)",
  cardSubtle: "rgba(240,232,218,0.6)",
  cardRaised: "rgba(255,252,245,0.92)",
  border: "rgba(180,155,120,0.30)",
  text: "#2C1F14",
  textMuted: "#8B6F4E",
  primaryButton: "#2C1F14",
  primaryButtonText: "#FFF8EE",
  secondaryButton: "rgba(180,155,120,0.18)",
  secondaryButtonText: "#2C1F14",
  dangerButton: "#B83232",
  dangerButtonText: "#FFF8EE",
  fontProse: "Inter_400Regular",
  fontStrong: "Inter_600SemiBold",
  fontMono: "IBMPlexMono_400Regular",
  fontMonoStrong: "IBMPlexMono_600SemiBold",
  pillDangerBg: "#F5DADA", pillDangerBorder: "#D9A0A0", pillDangerText: "#8B1A1A",
  pillNeutralBg: "rgba(180,155,120,0.15)", pillNeutralBorder: "rgba(180,155,120,0.35)", pillNeutralText: "#6B4E32",
  pillPrimaryBg: "#DDE8F5", pillPrimaryBorder: "#A8C4E0", pillPrimaryText: "#1A4070",
  pillSuccessBg: "#D8EDD8", pillSuccessBorder: "#95C895", pillSuccessText: "#1E5C1E",
  pillWarningBg: "#F5E8C8", pillWarningBorder: "#D4B060", pillWarningText: "#7A5000",
  navBackground: "rgba(235,224,205,0.94)",
  navBorder: "rgba(180,155,120,0.40)",
  navActiveBg: "rgba(180,155,120,0.28)",
  navActiveText: "#2C1F14",
  navInactiveText: "#8B6F4E",
  terminalBackground: "rgba(240,232,215,0.95)",
  terminalBorder: "rgba(180,155,120,0.30)",
  terminalText: "#2C1F14",
  terminalMuted: "#9B7F5E",
  focusRing: "#B87020",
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
      case "reader": return set({ mode, tokens: readerTokens });
      default: return set({ mode: "light", tokens: lightTokens });
    }
  },
  toggleTheme: () => {
    const current = get().mode;
    if (current === "light") get().setMode("dark");
    else if (current === "dark") get().setMode("cypherpunk");
    else if (current === "cypherpunk") get().setMode("reader");
    else get().setMode("light");
  }
}));
