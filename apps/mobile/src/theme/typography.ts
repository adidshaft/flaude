export const fontAssets = {
  IBMPlexMono_400Regular: require("../../assets/fonts/IBMPlexMono-Regular.ttf"),
  SourceSans3_400Regular: require("../../assets/fonts/SourceSans3-Regular.ttf"),
  SourceSans3_600SemiBold: require("../../assets/fonts/SourceSans3-SemiBold.ttf"),
} as const;

export const fontFamilies = {
  body: "SourceSans3_400Regular",
  medium: "SourceSans3_600SemiBold",
  semibold: "SourceSans3_600SemiBold",
  bold: "SourceSans3_600SemiBold",
  mono: "IBMPlexMono_400Regular",
  monoStrong: "IBMPlexMono_400Regular",
} as const;
