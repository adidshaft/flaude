export type AuthMethod = "password" | "apple" | "google";

export type AuthLink = {
  label: string;
  url: string;
};

const DEFAULT_PRIVACY_POLICY_URL = "https://flaude.app/privacy";
const DEFAULT_TERMS_URL = "https://flaude.app/terms";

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
  ];
}

export function getAuthMethodLabel(method: AuthMethod | null | undefined) {
  switch (method) {
    case "apple":
      return "Signed in with Apple";
    case "google":
      return "Signed in with Google";
    case "password":
      return "Signed in with email";
    default:
      return "Not signed in";
  }
}

export function getAuthProviderButtonLabel(method: Exclude<AuthMethod, "password">) {
  switch (method) {
    case "apple":
      return "Continue with Apple";
    case "google":
      return "Continue with Google";
    default:
      return method;
  }
}

export function getAuthProviderSummary(method: AuthMethod | null | undefined) {
  switch (method) {
    case "apple":
      return "Apple keeps the sign-in handoff tight on iPhone and iPad.";
    case "google":
      return "Google handles the identity handoff for invited workspace access.";
    case "password":
      return "Email and password remain available for invited workspace access.";
    default:
      return "Choose the provider that matches your invited workspace account.";
  }
}
