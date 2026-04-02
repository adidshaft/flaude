export type AuthMethod = "password";

export type AuthLink = {
  label: string;
  url: string;
};

const DEFAULT_PRIVACY_POLICY_URL = "https://flaude.app/privacy";
const DEFAULT_TERMS_URL = "https://flaude.app/terms";
const DEFAULT_ACCOUNT_DELETION_URL = "https://flaude.app/account-deletion";

function trimUrl(value: string | undefined, fallback: string) {
  const trimmed = value?.trim();
  return trimmed && /^https?:\/\//.test(trimmed) ? trimmed : fallback;
}

export function getAuthLegalLinks(): AuthLink[] {
  return [
    {
      label: "Privacy Policy",
      url: trimUrl(process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL, DEFAULT_PRIVACY_POLICY_URL),
    },
    {
      label: "Terms of Service",
      url: trimUrl(process.env.EXPO_PUBLIC_TERMS_URL, DEFAULT_TERMS_URL),
    },
    {
      label: "Account Deletion",
      url: trimUrl(process.env.EXPO_PUBLIC_ACCOUNT_DELETION_URL, DEFAULT_ACCOUNT_DELETION_URL),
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
