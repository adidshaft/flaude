import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const blockedCommandPatterns = [
  /\bnmap\b/i,
  /\bmasscan\b/i,
  /\bnikto\b/i,
  /\bhping3?\b/i,
  /\biperf3?\b/i,
  /\baircrack\b/i,
  /\bhydra\b/i,
  /\bhashcat\b/i,
  /\bxmrig\b/i,
  /\bminer\b/i,
  /\bcurl\b/i,
  /\bwget\b/i,
  /\bnc\b/i,
  /\bnetcat\b/i,
  /\bssh\b/i,
  /\bscp\b/i,
  /\brsync\b/i,
  /\bapt(-get)?\b/i,
  /\byum\b/i,
  /\bpacman\b/i,
  /\bdocker\b/i,
  /\bkubectl\b/i,
];

const approvalCommandPatterns = [
  /\brm\b/i,
  /\bgit\s+push\b/i,
  /\bdeploy\b/i,
  /\bnpm\s+publish\b/i,
  /\bpnpm\s+publish\b/i,
  /\bvercel\b/i,
  /\bnetlify\b/i,
];

const allowedExecutables = new Set([
  "ls",
  "pwd",
  "cat",
  "echo",
  "git",
  "find",
  "rg",
  "sed",
  "sleep",
]);

const readOnlyGitSubcommands = new Set([
  "status",
  "diff",
  "log",
  "show",
  "branch",
  "rev-parse",
]);

const isolatedExecutorOnlyExecutables = new Set([
  "node",
  "python",
  "python3",
  "sh",
]);

const allowlistedEgressExecutables = new Set([
  "npm",
  "pnpm",
]);

export const defaultWorkspaceLimits = {
  dailyBudgetCents: 2500,
  dailyTokenLimit: 500_000,
  maxConcurrentJobs: 3,
  maxProjectFiles: 200,
  maxLogBytes: 256_000,
  maxWallTimeMs: 120_000,
  maxCommandLength: 512,
};

export type CommandClassification = {
  allowed: boolean;
  requiresApproval: boolean;
  riskFlags: string[];
  reason?: string;
};

export type CommandClassificationOptions = {
  adapterKind?: "local_process" | "managed_vendor";
  executorKind?: "local_process" | "managed_vendor";
  allowlistEgressSupported?: boolean;
};

export function fingerprintIdempotency(
  scope: string,
  key: string,
  requestHash: string,
): string {
  return createHash("sha256").update(`${scope}:${key}:${requestHash}`).digest("hex");
}

export function hashToken(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

type SignedRequestInput = {
  body: string;
  method: string;
  nonce: string;
  path: string;
  secret: string;
  timestamp: string;
};

type VerifySignedRequestInput = SignedRequestInput & {
  maxAgeMs?: number;
  nowMs?: number;
  signature: string;
};

function canonicalizeSignedRequest(input: SignedRequestInput) {
  return [input.method.toUpperCase(), input.path, input.timestamp, input.nonce, input.body].join("\n");
}

export function signRequest(input: SignedRequestInput) {
  return createHmac("sha256", input.secret).update(canonicalizeSignedRequest(input)).digest("hex");
}

export function createSignedRequestHeaders(input: {
  body: string;
  method: string;
  nonce?: string;
  path: string;
  secret: string;
  timestamp?: string;
}) {
  const nonce = input.nonce ?? randomUUID();
  const timestamp = input.timestamp ?? new Date().toISOString();
  const signature = signRequest({
    body: input.body,
    method: input.method,
    nonce,
    path: input.path,
    secret: input.secret,
    timestamp,
  });

  return {
    "x-flaude-nonce": nonce,
    "x-flaude-signature": signature,
    "x-flaude-timestamp": timestamp,
  };
}

export function verifySignedRequest(input: VerifySignedRequestInput) {
  const parsedTimestamp = Date.parse(input.timestamp);
  if (!Number.isFinite(parsedTimestamp)) {
    return {
      ok: false as const,
      reason: "timestamp_invalid",
    };
  }

  const maxAgeMs = input.maxAgeMs ?? 5 * 60 * 1000;
  const nowMs = input.nowMs ?? Date.now();
  if (Math.abs(nowMs - parsedTimestamp) > maxAgeMs) {
    return {
      ok: false as const,
      reason: "timestamp_expired",
    };
  }

  const expected = signRequest(input);
  const providedBuffer = Buffer.from(input.signature, "utf8");
  const expectedBuffer = Buffer.from(expected, "utf8");
  if (
    providedBuffer.byteLength !== expectedBuffer.byteLength ||
    !timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    return {
      ok: false as const,
      reason: "signature_invalid",
    };
  }

  return {
    ok: true as const,
  };
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) {
    return false;
  }
  const candidate = scryptSync(password, salt, 64).toString("hex");
  return candidate === hash;
}

function tokenizeCommand(command: string) {
  return command.match(/(?:[^\s"]+|"[^"]*")+/g)?.map((part) => part.replaceAll('"', "")) ?? [];
}

function hasAbsoluteOrTraversalArg(tokens: string[]) {
  return tokens.some((token) => {
    if (token.startsWith("-")) {
      return false;
    }

    if (token.startsWith("/")) {
      return true;
    }

    return token.split("/").includes("..");
  });
}

function hasManagedIsolatedExecutor(options?: CommandClassificationOptions) {
  return options?.adapterKind === "managed_vendor" && options.executorKind === "managed_vendor";
}

export function classifyCommand(command: string, options: CommandClassificationOptions = {}): CommandClassification {
  const trimmed = command.trim();
  const riskFlags: string[] = [];

  if (trimmed.length === 0) {
    return {
      allowed: false,
      requiresApproval: false,
      riskFlags: ["empty_command"],
      reason: "Command cannot be empty.",
    };
  }

  if (trimmed.length > defaultWorkspaceLimits.maxCommandLength) {
    return {
      allowed: false,
      requiresApproval: false,
      riskFlags: ["command_too_long"],
      reason: "Command exceeds maximum length.",
    };
  }

  for (const pattern of blockedCommandPatterns) {
    if (pattern.test(trimmed)) {
      return {
        allowed: false,
        requiresApproval: false,
        riskFlags: ["blocked_pattern"],
        reason: "Command matches a blocked network or abuse pattern.",
      };
    }
  }

  const [executable = "", ...tokens] = tokenizeCommand(trimmed);
  if (!allowedExecutables.has(executable)) {
    if (isolatedExecutorOnlyExecutables.has(executable)) {
      if (hasManagedIsolatedExecutor(options)) {
        return {
          allowed: true,
          requiresApproval: false,
          riskFlags,
        };
      }

      return {
        allowed: false,
        requiresApproval: false,
        riskFlags: ["requires_isolated_executor"],
        reason: `Executable '${executable}' is disabled on the current executor. Use a managed isolated sandbox before running interpreters or shell scripts.`,
      };
    }

    if (allowlistedEgressExecutables.has(executable)) {
      if (hasManagedIsolatedExecutor(options) && options.allowlistEgressSupported) {
        return {
          allowed: true,
          requiresApproval: false,
          riskFlags: [...riskFlags, "allowlisted_egress_required"],
        };
      }

      const reason = hasManagedIsolatedExecutor(options)
        ? `Executable '${executable}' requires outbound package-install capability, which is not enabled on this executor.`
        : `Executable '${executable}' is disabled on the current executor because package-manager workflows need a stronger isolated sandbox.`;
      return {
        allowed: false,
        requiresApproval: false,
        riskFlags: ["package_manager_blocked"],
        reason,
      };
    }

    return {
      allowed: false,
      requiresApproval: false,
      riskFlags: ["unknown_executable"],
      reason: `Executable '${executable}' is not permitted in the MVP sandbox policy.`,
    };
  }

  if (hasAbsoluteOrTraversalArg(tokens)) {
    return {
      allowed: false,
      requiresApproval: false,
      riskFlags: ["path_escape"],
      reason: "Commands must stay inside the project workspace. Absolute paths and parent-directory traversal are blocked.",
    };
  }

  if (executable === "git") {
    const subcommand = tokens.find((token) => !token.startsWith("-"));
    if (!subcommand || !readOnlyGitSubcommands.has(subcommand)) {
      return {
        allowed: false,
        requiresApproval: false,
        riskFlags: ["git_capability_blocked"],
        reason: "Only read-only git inspection commands are supported in the current terminal posture.",
      };
    }
  }

  const requiresApproval = approvalCommandPatterns.some((pattern) => pattern.test(trimmed));
  if (requiresApproval) {
    riskFlags.push("requires_approval");
  }

  return {
    allowed: true,
    requiresApproval,
    riskFlags,
  };
}

export function requiresAllowlistEgress(classification: CommandClassification) {
  return classification.riskFlags.includes("allowlisted_egress_required");
}

export type RiskScoreInput = {
  estimatedTokens: number;
  concurrentJobs: number;
  repeatedPromptCount: number;
  isStepUpFresh: boolean;
  commandClassification?: CommandClassification;
};

export type RiskAction = "observe" | "step_up" | "block" | "suspend";
export type RiskSeverity = "low" | "medium" | "high" | "critical";

export function calculateRiskScore(input: RiskScoreInput) {
  let score = 0;
  const reasons: string[] = [];

  if (input.estimatedTokens > 100_000) {
    score += 30;
    reasons.push("large_estimated_token_burn");
  }

  if (input.concurrentJobs >= defaultWorkspaceLimits.maxConcurrentJobs) {
    score += 25;
    reasons.push("concurrency_pressure");
  }

  if (input.repeatedPromptCount >= 3) {
    score += 15;
    reasons.push("repeated_expensive_requests");
  }

  if (!input.isStepUpFresh) {
    score += 10;
    reasons.push("missing_fresh_step_up");
  }

  if (input.commandClassification && !input.commandClassification.allowed) {
    score += 40;
    reasons.push("blocked_command");
  }

  if (input.commandClassification?.requiresApproval) {
    score += 15;
    reasons.push("approval_required");
  }

  const action: RiskAction =
    score >= 80 ? "suspend" : score >= 60 ? "block" : score >= 35 ? "step_up" : "observe";
  const severity: RiskSeverity =
    score >= 80 ? "critical" : score >= 60 ? "high" : score >= 35 ? "medium" : "low";
  return {
    action,
    reasons,
    score: Math.min(score, 100),
    severity,
  };
}

export function checkBudget(input: {
  estimatedCostCents: number;
  estimatedTokens: number;
  settledCostCents: number;
  settledTokens: number;
  dailyBudgetCents: number;
  dailyTokenLimit: number;
}) {
  const nextCost = input.settledCostCents + input.estimatedCostCents;
  const nextTokens = input.settledTokens + input.estimatedTokens;
  return {
    allowed: nextCost <= input.dailyBudgetCents && nextTokens <= input.dailyTokenLimit,
    nextCost,
    nextTokens,
    costRemainingCents: Math.max(input.dailyBudgetCents - nextCost, 0),
    tokensRemaining: Math.max(input.dailyTokenLimit - nextTokens, 0),
  };
}

const secretRegexes = [
  /sk-[a-z0-9]{16,}/gi,
  /api[_-]?key["']?\s*[:=]\s*["'][^"']+["']/gi,
  /Bearer\s+[A-Za-z0-9._-]+/g,
];

export function redactSensitiveText(value: string): string {
  return secretRegexes.reduce((acc, regex) => acc.replace(regex, "[REDACTED]"), value);
}

export function encryptSecret(secret: string, encryptionKey: string): string {
  const key = createHash("sha256").update(encryptionKey).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64");
}

export function decryptSecret(payload: string, encryptionKey: string): string {
  const key = createHash("sha256").update(encryptionKey).digest();
  const buffer = Buffer.from(payload, "base64");
  const iv = buffer.subarray(0, 12);
  const tag = buffer.subarray(12, 28);
  const encrypted = buffer.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return `${decipher.update(encrypted)}${decipher.final("utf8")}`;
}

const envSchema = z.object({
  FLAUDE_JWT_SECRET: z.string().min(16),
});

export function validateSecurityEnv(input: unknown) {
  return envSchema.parse(input);
}
