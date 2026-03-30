export const fontAssets = {
  IBMPlexMono_400Regular: require("@expo-google-fonts/ibm-plex-mono/400Regular/IBMPlexMono_400Regular.ttf"),
  IBMPlexMono_500Medium: require("@expo-google-fonts/ibm-plex-mono/500Medium/IBMPlexMono_500Medium.ttf"),
  SourceSans3_400Regular: require("@expo-google-fonts/source-sans-3/400Regular/SourceSans3_400Regular.ttf"),
  SourceSans3_500Medium: require("@expo-google-fonts/source-sans-3/500Medium/SourceSans3_500Medium.ttf"),
  SourceSans3_600SemiBold: require("@expo-google-fonts/source-sans-3/600SemiBold/SourceSans3_600SemiBold.ttf"),
  SourceSans3_700Bold: require("@expo-google-fonts/source-sans-3/700Bold/SourceSans3_700Bold.ttf"),
} as const;

export const fontFamilies = {
  body: "SourceSans3_400Regular",
  medium: "SourceSans3_500Medium",
  semibold: "SourceSans3_600SemiBold",
  bold: "SourceSans3_700Bold",
  mono: "IBMPlexMono_400Regular",
  monoStrong: "IBMPlexMono_500Medium",
} as const;
