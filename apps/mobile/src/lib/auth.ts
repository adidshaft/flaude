export type AuthMethod = "password";

export type AuthLink = {
  label: string;
  url: string;
};

const DEFAULT_PUBLIC_ORIGIN = "https://flaude.app";
const DEFAULT_PRIVACY_POLICY_PATH = "/privacy";
const DEFAULT_TERMS_PATH = "/terms";
const DEFAULT_ACCOUNT_DELETION_PATH = "/account-deletion";

function trimUrl(value: string | undefined, fallback: string) {
  const trimmed = value?.trim();
  return trimmed && /^https?:\/\//.test(trimmed) ? trimmed : fallback;
}

function buildPublicUrl(apiBaseUrl: string | null | undefined, path: string) {
  const trimmedBase = apiBaseUrl?.trim();
  if (trimmedBase && /^https?:\/\//.test(trimmedBase)) {
    try {
      return new URL(path, trimmedBase).toString();
    } catch {
      // Fall back to the public origin if the configured base is malformed.
    }
  }

  return new URL(path, DEFAULT_PUBLIC_ORIGIN).toString();
}

export function getAuthLegalLinks(apiBaseUrl?: string | null): AuthLink[] {
  return [
    {
      label: "Privacy Policy",
      url: trimUrl(
        process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL,
        buildPublicUrl(apiBaseUrl, DEFAULT_PRIVACY_POLICY_PATH),
      ),
    },
    {
      label: "Terms of Service",
      url: trimUrl(process.env.EXPO_PUBLIC_TERMS_URL, buildPublicUrl(apiBaseUrl, DEFAULT_TERMS_PATH)),
    },
    {
      label: "Account Deletion",
      url: trimUrl(
        process.env.EXPO_PUBLIC_ACCOUNT_DELETION_URL,
        buildPublicUrl(apiBaseUrl, DEFAULT_ACCOUNT_DELETION_PATH),
      ),
    },
  ];
}

export function getAuthMethodLabel(method: AuthMethod | null | undefined) {
  return method ? "Signed in with email and password" : "Not signed in";
}

export function getAuthPostureSummary(method: AuthMethod | null | undefined) {
  return method
    ? "This workspace session is using email and password."
    : "Use the invited workspace email and password to sign in.";
}
