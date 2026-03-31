import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';

export const fontAssets = {
  IBMPlexMono_400Regular: require("../../assets/fonts/IBMPlexMono-Regular.ttf"),
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} as const;

export const fontFamilies = {
  mono: "IBMPlexMono_400Regular",
  monoStrong: "IBMPlexMono_600SemiBold",
  prose: "Inter_400Regular",
  proseMedium: "Inter_500Medium",
  proseStrong: "Inter_600SemiBold",
  proseBold: "Inter_700Bold",
} as const;
