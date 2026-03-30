export const fontAssets = {
  IBMPlexMono_400Regular: require("@expo-google-fonts/ibm-plex-mono/400Regular/IBMPlexMono_400Regular.ttf"),
  SourceSans3_400Regular: require("@expo-google-fonts/source-sans-3/400Regular/SourceSans3_400Regular.ttf"),
  SourceSans3_600SemiBold: require("@expo-google-fonts/source-sans-3/600SemiBold/SourceSans3_600SemiBold.ttf"),
} as const;

export const fontFamilies = {
  body: "SourceSans3_400Regular",
  medium: "SourceSans3_600SemiBold",
  semibold: "SourceSans3_600SemiBold",
  bold: "SourceSans3_600SemiBold",
  mono: "IBMPlexMono_400Regular",
  monoStrong: "IBMPlexMono_400Regular",
} as const;
