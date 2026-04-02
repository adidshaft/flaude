import { beforeEach, describe, expect, it, vi } from "vitest";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import {
  resolveAuthProviderSupport,
  verifyAppleIdentityToken,
  verifyGoogleIdentityToken,
} from "./auth-providers.js";

function buildResponse(keys: object[]) {
  return {
    json: async () => ({ keys }),
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ keys }),
  };
}

describe("auth provider helpers", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("describes provider availability from backend config", () => {
    const support = resolveAuthProviderSupport({
      appleAudience: "com.flaude.mobile",
      appleJwksUrl: "https://apple.example/keys",
      googleAudiences: ["google-ios-client"],
      googleJwksUrl: "https://google.example/keys",
    });

    expect(support.apple.available).toBe(true);
    expect(support.google.available).toBe(true);
  });

  it("verifies Apple identity tokens and extracts the provider subject", async () => {
    const { privateKey, publicKey } = await generateKeyPair("RS256");
    const jwk = await exportJWK(publicKey);
    jwk.kid = "apple-key";

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => buildResponse([jwk])) as typeof fetch,
    );

    const token = await new SignJWT({
      email: "invitee@flaude.test",
      sub: "apple-subject-1",
    })
      .setProtectedHeader({ alg: "RS256", kid: "apple-key" })
      .setAudience("com.flaude.mobile")
      .setIssuedAt()
      .setIssuer("https://appleid.apple.com")
      .sign(privateKey);

    const result = await verifyAppleIdentityToken(token, {
      appleAudience: "com.flaude.mobile",
      appleJwksUrl: "https://apple.example/keys",
      googleAudiences: [],
      googleJwksUrl: "https://google.example/keys",
    });

    expect(result).toEqual({
      email: "invitee@flaude.test",
      name: null,
      provider: "apple",
      subject: "apple-subject-1",
    });
  });

  it("verifies Google identity tokens and extracts the provider profile", async () => {
    const { privateKey, publicKey } = await generateKeyPair("RS256");
    const jwk = await exportJWK(publicKey);
    jwk.kid = "google-key";

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => buildResponse([jwk])) as typeof fetch,
    );

    const token = await new SignJWT({
      email: "invitee@flaude.test",
      name: "Invitee Beta",
      sub: "google-subject-1",
    })
      .setProtectedHeader({ alg: "RS256", kid: "google-key" })
      .setAudience("google-ios-client")
      .setIssuedAt()
      .setIssuer("https://accounts.google.com")
      .sign(privateKey);

    const result = await verifyGoogleIdentityToken(token, {
      appleAudience: null,
      appleJwksUrl: "https://apple.example/keys",
      googleAudiences: ["google-ios-client"],
      googleJwksUrl: "https://google.example/keys",
    });

    expect(result).toEqual({
      email: "invitee@flaude.test",
      name: "Invitee Beta",
      provider: "google",
      subject: "google-subject-1",
    });
  });
});
