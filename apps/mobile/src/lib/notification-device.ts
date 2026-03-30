export function mapNotificationPlatform(platformOs: string) {
  if (platformOs === "ios" || platformOs === "android" || platformOs === "web") {
    return platformOs;
  }
  return null;
}

export function normalizeDevicePushToken(token: { data?: unknown } | null | undefined) {
  return typeof token?.data === "string" && token.data.trim().length > 0 ? token.data.trim() : null;
}

export function buildTokenHint(token: string) {
  return `${token.slice(0, 6)}...${token.slice(-4)}`;
}
