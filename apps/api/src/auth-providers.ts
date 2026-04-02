import { createRemoteJWKSet, jwtVerify } from "jose";

type ProviderAuthKind = "apple" | "google";

export type ProviderAuthSupport = {
  available: boolean;
  label: string;
  reason: string;
};

export type AuthProviderConfig = {
  appleAudience: string | null;
  appleJwksUrl: string;
  googleAudiences: string[];
  googleJwksUrl: string;
};

export type ExternalIdentity = {
  email: string | null;
  name: string | null;
  provider: ProviderAuthKind;
  subject: string;
};

type AppleClaims = {
  email?: string;
  email_verified?: boolean | "true" | "false";
  nonce?: string;
  sub: string;
};

type GoogleClaims = {
  email?: string;
  email_verified?: boolean | "true" | "false";
  iss?: string;
  name?: string;
  picture?: string;
  nonce?: string;
  sub: string;
};

const appleJwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
const googleJwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function getJwks(url: string, cache: Map<string, ReturnType<typeof createRemoteJWKSet>>) {
  const cached = cache.get(url);
  if (cached) {
    return cached;
  }

  const jwks = createRemoteJWKSet(new URL(url));
  cache.set(url, jwks);
  return jwks;
}

function normalizeEmail(email: string | undefined) {
  const trimmed = email?.trim();
  return trimmed ? trimmed.toLowerCase() : null;
}

function normalizeName(name: string | undefined, email: string | null) {
  const trimmed = name?.trim();
  if (trimmed) {
    return trimmed;
  }

  if (email) {
    return email.split("@")[0] ?? "Flaude user";
  }

  return "Flaude user";
}

export function resolveAuthProviderSupport(config: AuthProviderConfig): Record<ProviderAuthKind, ProviderAuthSupport> {
  return {
    apple: config.appleAudience
      ? {
          available: true,
          label: "Sign in with Apple",
          reason: "Apple sign-in is configured for this build.",
        }
      : {
          available: false,
          label: "Sign in with Apple",
          reason: "Apple sign-in is not configured on this backend yet.",
        },
    google:
      config.googleAudiences.length > 0
        ? {
            available: true,
            label: "Google Sign-In",
            reason: "Google sign-in is configured for this build.",
          }
        : {
            available: false,
            label: "Google Sign-In",
            reason: "Google sign-in is not configured on this backend yet.",
          },
  };
}

export async function verifyAppleIdentityToken(
  token: string,
  config: AuthProviderConfig,
  expectedNonce?: string | null,
): Promise<ExternalIdentity> {
  if (!config.appleAudience) {
    throw new Error("APPLE_SIGN_IN_UNAVAILABLE");
  }

  const verified = await jwtVerify<AppleClaims>(
    token,
    getJwks(config.appleJwksUrl, appleJwksCache),
    {
      audience: config.appleAudience,
      issuer: "https://appleid.apple.com",
    },
  );

  if (expectedNonce && verified.payload.nonce !== expectedNonce) {
    throw new Error("APPLE_SIGN_IN_INVALID_NONCE");
  }

  return {
    email: normalizeEmail(verified.payload.email),
    name: null,
    provider: "apple",
    subject: verified.payload.sub,
  };
}

export async function verifyGoogleIdentityToken(
  token: string,
  config: AuthProviderConfig,
  expectedNonce?: string | null,
): Promise<ExternalIdentity> {
  if (!config.googleAudiences.length) {
    throw new Error("GOOGLE_SIGN_IN_UNAVAILABLE");
  }

  const verified = await jwtVerify<GoogleClaims>(
    token,
    getJwks(config.googleJwksUrl, googleJwksCache),
    {
      audience: config.googleAudiences,
    },
  );

  if (verified.payload.iss !== "https://accounts.google.com" && verified.payload.iss !== "accounts.google.com") {
    throw new Error("GOOGLE_SIGN_IN_INVALID_ISSUER");
  }

  if (expectedNonce && verified.payload.nonce !== expectedNonce) {
    throw new Error("GOOGLE_SIGN_IN_INVALID_NONCE");
  }

  return {
    email: normalizeEmail(verified.payload.email),
    name: normalizeName(verified.payload.name, normalizeEmail(verified.payload.email)),
    provider: "google",
    subject: verified.payload.sub,
  };
}

export function buildProviderFallbackName(provider: ProviderAuthKind, email: string | null) {
  return normalizeName(undefined, email) ?? `${provider} user`;
}
