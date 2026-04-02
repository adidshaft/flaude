import { createHash, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import Fastify from "fastify";
import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import { jwtVerify, SignJWT } from "jose";
import type { FastifyReply, FastifyRequest } from "fastify";
import { eventTypeSchema, remoteExecutionJournalSchema } from "@flaude/contracts";
import type {
  AdminAuditEvent,
  ApiJob,
  ApiJobRemoteExecution,
  AuditContext,
  ConversationMode,
  ProviderId,
  StreamEvent,
  User,
} from "@flaude/contracts";
import { FlaudeStore } from "@flaude/db";
import { createDenyAllExecutionPolicy, sendManagedVendorExecutionInput } from "@flaude/execution";
import {
  estimateBuildUsage,
  estimateChatRequestUsage,
  estimateDeployUsage,
  estimateTerminalCommandUsage,
  getConversationModeHistoryLimit,
  getConversationModeSummaryLookback,
  getModelCatalog,
  getProviderReadiness,
  getRuntimeMode,
} from "@flaude/runtime";
import { startWorkerLoop } from "@flaude/orchestrator";
import {
  PLAN_CATALOG,
  calculateRiskScore,
  checkBudget,
  classifyCommand,
  decryptSecret,
  evaluateEntitlementAccess,
  encryptSecret,
  hashPassword,
  redactSensitiveText,
  resolveBillingSummary,
  verifyPassword,
} from "@flaude/security";
import { createArtifactStore } from "@flaude/storage";
import {
  buildProviderFallbackName,
  resolveAuthProviderSupport,
  verifyAppleIdentityToken,
  verifyGoogleIdentityToken,
  type ExternalIdentity,
} from "./auth-providers.js";
import { loadConfig, type AppConfig } from "./config.js";

type SessionLike = NonNullable<Awaited<ReturnType<FlaudeStore["getSessionById"]>>>;

const LIVE_PROVIDER_IDS = ["openai", "anthropic", "gemini"] as const;
const ACTIVATION_RISK_WINDOW_HOURS = 24;
const PROJECT_ARTIFACT_SUPPORTED_TYPES = ["website", "cloud-service"] as const;
const ADMIN_AUDIT_ENTITY_TYPES = ["chat_session", "job", "notification", "terminal_session", "workspace"] as const;
const MAX_REALTIME_SUBSCRIPTIONS = 16;

type AuthContext = {
  session: SessionLike;
  user: User;
};

declare module "fastify" {
  interface FastifyRequest {
    authContext?: AuthContext;
  }
}

export async function buildServer(configInput?: AppConfig) {
  const config = configInput ?? loadConfig();
  await mkdir(config.storageRoot, { recursive: true });

  const artifactStore = createArtifactStore(config.artifactStoreConfig);
  const store = await FlaudeStore.create(config.dbUrl);
  const app = Fastify({
    logger: {
      level: config.nodeEnv === "production" ? "info" : config.nodeEnv === "test" ? "warn" : "debug",
      serializers: {
        req(request) {
          return {
            id: request.id,
            method: request.method,
            url: request.url,
          };
        },
      },
    },
  });

  const encoder = new TextEncoder();
  const jwtSecret = encoder.encode(config.jwtSecret);
  const worker = config.enableEmbeddedWorker
    ? startWorkerLoop({
        artifactStore,
        encryptionSecret: config.jwtSecret,
        executionConfig: config.executionConfig,
        previewBasePath: "/v1",
        runtimeConfig: config.providerConfig,
        store,
      })
    : null;

  await app.register(cors, {
    origin: true,
    credentials: true,
  });
  await app.register(websocket);

  app.decorate("store", store);
  app.decorate("config", config);
  type StoredJob = NonNullable<Awaited<ReturnType<typeof store.getJob>>>;

  app.addHook("onClose", async () => {
    await worker?.stop();
    await store.close();
  });

  function createCorrelationId() {
    return `corr_${randomUUID()}`;
  }

  async function resolveExternalUser(input: {
    displayName?: string | null;
    identity: ExternalIdentity;
  }) {
    const existingIdentityUser = await store.getUserByIdentity(input.identity.provider, input.identity.subject);
    if (existingIdentityUser) {
      return {
        user: existingIdentityUser,
        userCreated: false,
      };
    }

    if (input.identity.email) {
      const existingEmailUser = await store.getUserByEmail(input.identity.email);
      if (existingEmailUser) {
        await store.linkUserIdentity({
          email: input.identity.email,
          provider: input.identity.provider,
          subject: input.identity.subject,
          userId: existingEmailUser.user.id,
        });
        return {
          user: existingEmailUser.user,
          userCreated: false,
        };
      }
    }

    const email = input.identity.email ?? `${input.identity.provider}.${input.identity.subject}@auth.flaude.invalid`;
    const name =
      input.displayName?.trim() ||
      input.identity.name ||
      buildProviderFallbackName(input.identity.provider, input.identity.email);
    const user = await store.registerUser({
      email,
      name,
      passwordHash: hashPassword(randomUUID()),
    });

    await store.linkUserIdentity({
      email: input.identity.email,
      provider: input.identity.provider,
      subject: input.identity.subject,
      userId: user.id,
    });

    return {
      user,
      userCreated: true,
    };
  }

  async function issueProviderSession(input: {
    deviceId: string;
    displayName?: string | null;
    identity: ExternalIdentity;
    request: FastifyRequest;
  }) {
    const { user } = await resolveExternalUser({
      displayName: input.displayName,
      identity: input.identity,
    });
    const workspaces = await store.listWorkspacesForUser(user.id);
    const workspace =
      workspaces[0] ??
      (await store.createWorkspace({
        name: `${user.name}'s Workspace`,
        ownerUserId: user.id,
      }));

    await store.seedStarterProject(workspace.id);
    const tokens = await issueTokens(
      user,
      input.deviceId,
      input.request.ip,
      input.request.headers["user-agent"] ?? null,
    );

    return {
      currentWorkspaceId: workspace.id,
      tokens,
      user,
      workspaces: await store.listWorkspacesForUser(user.id),
    };
  }

  function buildAuditContext(input: Partial<AuditContext> = {}): AuditContext {
    return {
      correlationId: typeof input.correlationId === "string" ? input.correlationId : null,
      requestId: typeof input.requestId === "string" ? input.requestId : null,
      userId: typeof input.userId === "string" ? input.userId : null,
      projectId: typeof input.projectId === "string" ? input.projectId : null,
      jobId: typeof input.jobId === "string" ? input.jobId : null,
      chatSessionId: typeof input.chatSessionId === "string" ? input.chatSessionId : null,
      terminalSessionId: typeof input.terminalSessionId === "string" ? input.terminalSessionId : null,
      usageEntryId: typeof input.usageEntryId === "string" ? input.usageEntryId : null,
      runtime: input.runtime && typeof input.runtime === "object" ? input.runtime : {},
      policy: input.policy && typeof input.policy === "object" ? input.policy : {},
    };
  }

  function getAuditContextFromPayload(payload: Record<string, unknown>): AuditContext {
    return payload.auditContext && typeof payload.auditContext === "object"
      ? buildAuditContext(payload.auditContext as Partial<AuditContext>)
      : buildAuditContext();
  }

  async function appendAuditEvent(input: {
    workspaceId: string;
    entityType: "chat_session" | "job" | "notification" | "terminal_session" | "workspace";
    entityId: string;
    eventType: Awaited<ReturnType<typeof store.appendEvent>>["eventType"];
    auditContext?: Partial<AuditContext>;
    payload?: Record<string, unknown>;
  }) {
    return store.appendEvent({
      workspaceId: input.workspaceId,
      entityType: input.entityType,
      entityId: input.entityId,
      eventType: input.eventType,
      auditContext: buildAuditContext(input.auditContext),
      payload: input.payload,
    });
  }

  async function createAuditedRiskEvent(input: {
    workspaceId: string;
    userId?: string | null;
    jobId?: string | null;
    aggregationKey?: string | null;
    severity: "low" | "medium" | "high" | "critical";
    score: number;
    reason: string;
    action: "observe" | "step_up" | "block" | "suspend";
    auditContext?: Partial<AuditContext>;
    payload?: Record<string, unknown>;
  }) {
    const payload = {
      ...(input.payload ?? {}),
      auditContext: buildAuditContext(input.auditContext),
    };

    if (input.aggregationKey) {
      return store.createOrMergeRiskEvent({
        action: input.action,
        aggregationKey: input.aggregationKey,
        jobId: input.jobId,
        payload,
        reason: input.reason,
        score: input.score,
        severity: input.severity,
        userId: input.userId,
        workspaceId: input.workspaceId,
      });
    }

    return store.createRiskEvent({
      workspaceId: input.workspaceId,
      userId: input.userId,
      jobId: input.jobId,
      severity: input.severity,
      score: input.score,
      reason: input.reason,
      action: input.action,
      payload,
    });
  }

  function buildPolicyBlockedAggregationKey(input: {
    projectId?: string | null;
    reason: string;
    terminalSessionId?: string | null;
  }) {
    return createHash("sha256")
      .update(
        JSON.stringify({
          kind: "policy_blocked",
          projectId: input.projectId ?? null,
          reason: input.reason,
          terminalSessionId: input.terminalSessionId ?? null,
        }),
      )
      .digest("hex");
  }

  function toApiJobPayload(payload: Record<string, unknown>): ApiJob["payload"] {
    const remoteExecution = getRemoteExecutionPayload(payload);
    return {
      cancelRequestedAt: getJobCancelRequestedAt(payload),
      previewUrl: typeof payload.previewUrl === "string" ? payload.previewUrl : null,
      remoteExecution: toApiRemoteExecution(remoteExecution),
    };
  }

  function toApiJob(job: StoredJob | null): ApiJob | null {
    if (!job) {
      return null;
    }

    return {
      ...job,
      payload: toApiJobPayload(job.payload),
    };
  }

  function toApiRemoteExecution(remoteExecution: ReturnType<typeof getRemoteExecutionPayload>): ApiJobRemoteExecution | null {
    if (!remoteExecution) {
      return null;
    }

    return {
      cancelRequestedAt: remoteExecution.cancelRequestedAt,
      cursor: remoteExecution.cursor,
      postSpawnInputSupported:
        remoteExecution.adapterKind === "managed_vendor" && remoteExecution.executorKind === "local_process",
      remoteStatus: remoteExecution.remoteStatus,
    };
  }

  function toApiEventPayload(event: StreamEvent): Record<string, unknown> {
    const payload = event.payload ?? {};

    switch (event.eventType) {
      case "chat.delta":
        return {
          delta: typeof payload.delta === "string" ? payload.delta : "",
          jobId: typeof payload.jobId === "string" ? payload.jobId : null,
        };
      case "chat.completed":
        return {
          jobId: typeof payload.jobId === "string" ? payload.jobId : null,
          messageId: typeof payload.messageId === "string" ? payload.messageId : null,
        };
      case "job.queued":
        return {
          type: typeof payload.type === "string" ? payload.type : null,
        };
      case "job.started":
        return {
          attemptCount: typeof payload.attemptCount === "number" ? payload.attemptCount : 1,
          recovered: payload.recovered === true,
        };
      case "job.updated":
        return {
          attemptCount: typeof payload.attemptCount === "number" ? payload.attemptCount : null,
          cancelRequested: payload.cancelRequested === true,
          cancelRequestedAt: typeof payload.cancelRequestedAt === "string" ? payload.cancelRequestedAt : null,
          recovered: payload.recovered === true,
          status: typeof payload.status === "string" ? payload.status : null,
        };
      case "job.cancel_requested":
        return {
          cancelRequested: true,
          cancelRequestedAt: typeof payload.cancelRequestedAt === "string" ? payload.cancelRequestedAt : null,
          status: typeof payload.status === "string" ? payload.status : null,
        };
      case "job.canceled":
      case "job.completed":
        return {
          status: typeof payload.status === "string" ? payload.status : null,
        };
      case "job.failed":
      case "policy.blocked":
        return {
          code: typeof payload.code === "string" ? payload.code : null,
          message: typeof payload.message === "string" ? payload.message : null,
          status: typeof payload.status === "string" ? payload.status : null,
        };
      case "run.log":
      case "terminal.output":
        return {
          line: typeof payload.line === "string" ? payload.line : "",
        };
      case "usage.updated":
        return {
          actualCostCents: typeof payload.actualCostCents === "number" ? payload.actualCostCents : 0,
          actualTokens: typeof payload.actualTokens === "number" ? payload.actualTokens : 0,
        };
      case "terminal.session_created":
        return {
          status: typeof payload.status === "string" ? payload.status : null,
          title: typeof payload.title === "string" ? payload.title : null,
        };
      case "terminal.session_updated":
        return {
          status: typeof payload.status === "string" ? payload.status : null,
          title: typeof payload.title === "string" ? payload.title : null,
        };
      case "terminal.command_accepted":
        return {
          command: typeof payload.command === "string" ? payload.command : null,
          jobId: typeof payload.jobId === "string" ? payload.jobId : null,
          projectId: typeof payload.projectId === "string" ? payload.projectId : null,
          status: typeof payload.status === "string" ? payload.status : null,
        };
      case "terminal.input_sent":
        return {
          appendedNewline: payload.appendedNewline === true,
          inputBytes: typeof payload.inputBytes === "number" ? payload.inputBytes : 0,
        };
      case "terminal.command_finished":
        return {
          code: typeof payload.code === "string" ? payload.code : null,
          jobId: typeof payload.jobId === "string" ? payload.jobId : null,
          status: typeof payload.status === "string" ? payload.status : null,
        };
      case "terminal.cancel_requested":
        return {
          cancelRequestedAt: typeof payload.cancelRequestedAt === "string" ? payload.cancelRequestedAt : null,
          jobId: typeof payload.jobId === "string" ? payload.jobId : null,
          status: typeof payload.status === "string" ? payload.status : null,
        };
      case "workspace.billing_updated":
        return {
          billingStatus: typeof payload.billingStatus === "string" ? payload.billingStatus : null,
          changedFields: Array.isArray(payload.changedFields)
            ? payload.changedFields.filter((field): field is string => typeof field === "string")
            : [],
          dailyBudgetCents: typeof payload.dailyBudgetCents === "number" ? payload.dailyBudgetCents : null,
          dailyTokenLimit: typeof payload.dailyTokenLimit === "number" ? payload.dailyTokenLimit : null,
          lowCreditWarningCents:
            typeof payload.lowCreditWarningCents === "number" ? payload.lowCreditWarningCents : null,
          managedCreditBalanceCents:
            typeof payload.managedCreditBalanceCents === "number" ? payload.managedCreditBalanceCents : null,
          planId: typeof payload.planId === "string" ? payload.planId : null,
          status: typeof payload.status === "string" ? payload.status : null,
        };
      case "workspace.activation_checkpoint":
        return {
          checkpoint: typeof payload.checkpoint === "string" ? payload.checkpoint : null,
          detail: typeof payload.detail === "string" ? payload.detail : null,
          surface: typeof payload.surface === "string" ? payload.surface : null,
        };
      default:
        return typeof payload === "object" && payload ? payload : {};
    }
  }

  function toApiEvent(event: StreamEvent): StreamEvent {
    return {
      ...event,
      payload: toApiEventPayload(event),
    };
  }

  function summarizeAdminAuditEvent(event: StreamEvent, details: Record<string, unknown>) {
    switch (event.eventType) {
      case "job.queued":
        return `Queued ${typeof details.type === "string" ? details.type : "job"}`;
      case "job.started":
        return details.recovered === true ? "Recovered running job" : "Started job";
      case "job.updated":
        return `Updated job status${typeof details.status === "string" ? ` to ${details.status}` : ""}`;
      case "job.cancel_requested":
        return "Requested job cancellation";
      case "job.canceled":
        return "Canceled job";
      case "job.completed":
        return "Completed job";
      case "job.failed":
        return typeof details.message === "string" && details.message.length
          ? `Job failed: ${details.message}`
          : "Job failed";
      case "chat.delta":
        return "Streamed chat delta";
      case "chat.completed":
        return "Completed chat response";
      case "run.log":
        return "Emitted run log output";
      case "usage.updated":
        return "Updated usage totals";
      case "notification.created":
        return "Created notification";
      case "policy.blocked":
        return typeof details.message === "string" && details.message.length
          ? `Policy blocked action: ${details.message}`
          : "Policy blocked action";
      case "workspace.activation_checkpoint":
        return typeof details.checkpoint === "string" && details.checkpoint.length
          ? `Recorded activation checkpoint: ${details.checkpoint}`
          : "Recorded activation checkpoint";
      case "terminal.session_created":
        return "Created terminal session";
      case "terminal.session_updated":
        return `Updated terminal session${typeof details.status === "string" ? ` to ${details.status}` : ""}`;
      case "terminal.command_accepted":
        return typeof details.command === "string" && details.command.length
          ? `Accepted terminal command: ${details.command}`
          : "Accepted terminal command";
      case "terminal.output":
        return "Emitted terminal output";
      case "terminal.input_sent":
        return "Sent terminal input";
      case "terminal.command_finished":
        return `Finished terminal command${typeof details.status === "string" ? ` as ${details.status}` : ""}`;
      case "terminal.cancel_requested":
        return "Requested terminal cancel";
      case "workspace.billing_updated":
        return Array.isArray(details.changedFields) && details.changedFields.length > 0
          ? `Updated workspace billing controls: ${details.changedFields.join(", ")}`
          : "Updated workspace billing controls";
      default:
        return event.eventType;
    }
  }

  function toAdminAuditEvent(event: StreamEvent): AdminAuditEvent {
    const details = toApiEventPayload(event);
    return {
      auditContext: event.auditContext,
      createdAt: event.createdAt,
      details,
      entityId: event.entityId,
      entityType: event.entityType,
      eventType: event.eventType,
      id: event.id,
      kind: "stream_event",
      seq: event.seq,
      summary: summarizeAdminAuditEvent(event, details),
      workspaceId: event.workspaceId,
    };
  }

  async function signAccessToken(user: User, session: SessionLike) {
    return new SignJWT({
      did: session.deviceId,
      role: user.role,
      sid: session.id,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime("15m")
      .sign(jwtSecret);
  }

  async function signArtifactPreviewToken(
    artifactId: string,
    user: User,
    session: SessionLike,
    workspaceId: string,
  ) {
    return new SignJWT({
      art: artifactId,
      did: session.deviceId,
      role: user.role,
      sid: session.id,
      typ: "artifact_preview",
      wid: workspaceId,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime("2m")
      .sign(jwtSecret);
  }

  async function issueTokens(user: User, deviceId: string, ip?: string | null, userAgent?: string | null) {
    const refreshToken = `refresh_${randomUUID()}_${randomUUID()}`;
    const session = await store.createSession({
      deviceId,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      ip,
      refreshToken,
      userAgent,
      userId: user.id,
    });
    const accessToken = await signAccessToken(user, session);

    return {
      accessToken,
      deviceId,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      refreshToken,
      sessionId: session.id,
    };
  }

  async function authenticate(request: FastifyRequest) {
    const header = request.headers.authorization;
    const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) {
      throwApiError(request, 401, "auth_missing", "Authorization token is required.");
    }

    const verified = await jwtVerify(token!, jwtSecret).catch(() => null);
    if (!verified?.payload?.sub || typeof verified.payload.sid !== "string") {
      throwApiError(request, 401, "auth_invalid", "Session token is invalid or expired.");
    }

    const session = await store.getSessionById(verified.payload.sid);
    if (!session || session.revokedAt || Date.parse(session.expiresAt) <= Date.now()) {
      throwApiError(request, 401, "auth_expired", "Session is no longer active.");
    }

    const user = await store.getUserById(verified.payload.sub);
    if (!user) {
      throwApiError(request, 401, "auth_invalid", "Session user does not exist.");
    }

    request.authContext = { session, user };
    await store.touchSession(session.id, request.ip, request.headers["user-agent"] ?? null);
    return request.authContext;
  }

  function authContextOrThrow(request: FastifyRequest) {
    if (!request.authContext) {
      throw new Error("Authentication context is unavailable.");
    }

    return request.authContext;
  }

  async function authenticateFromAnyToken(request: FastifyRequest) {
    const header = request.headers.authorization;
    const authorizationToken = header?.startsWith("Bearer ") ? header.slice(7) : null;
    const queryToken =
      request.query && typeof request.query === "object" && "accessToken" in request.query
        ? String(request.query.accessToken)
        : null;
    const token = authorizationToken ?? queryToken;

    if (!token) {
      throwApiError(request, 401, "auth_missing", "Access token is required.");
    }

    const verified = await jwtVerify(token, jwtSecret).catch(() => null);
    if (!verified?.payload?.sub || typeof verified.payload.sid !== "string") {
      throwApiError(request, 401, "auth_invalid", "Session token is invalid or expired.");
    }

    const session = await store.getSessionById(verified.payload.sid);
    const user = session ? await store.getUserById(verified.payload.sub) : null;
    if (!session || !user || session.revokedAt || Date.parse(session.expiresAt) <= Date.now()) {
      throwApiError(request, 401, "auth_expired", "Session is no longer active.");
    }

    request.authContext = { session, user };
    return request.authContext;
  }

  function sendRealtimeMessage(
    socket: {
      send: (payload: string) => void;
    },
    payload: Record<string, unknown>,
  ) {
    try {
      socket.send(JSON.stringify(payload));
    } catch {
      // Ignore socket-send failures during shutdown or disconnect races.
    }
  }

  function sendRealtimeError(
    socket: {
      send: (payload: string) => void;
    },
    request: FastifyRequest,
    error: unknown,
    fallbackCode = "realtime_error",
    fallbackMessage = "Realtime stream failed.",
  ) {
    const shape =
      error && typeof error === "object"
        ? (error as {
            code?: string;
            details?: Record<string, unknown>;
            message?: string;
            retryable?: boolean;
          })
        : {};
    sendRealtimeMessage(socket, {
      type: "error",
      code: typeof shape.code === "string" ? shape.code : fallbackCode,
      details: typeof shape.details === "object" ? shape.details : undefined,
      message: typeof shape.message === "string" ? shape.message : fallbackMessage,
      requestId: request.id,
      retryable: Boolean(shape.retryable),
    });
  }

  function isRealtimeEntityType(value: unknown): value is (typeof ADMIN_AUDIT_ENTITY_TYPES)[number] {
    return typeof value === "string" && ADMIN_AUDIT_ENTITY_TYPES.includes(value as (typeof ADMIN_AUDIT_ENTITY_TYPES)[number]);
  }

  async function authorizeRealtimeSubscription(
    request: FastifyRequest,
    entityType: (typeof ADMIN_AUDIT_ENTITY_TYPES)[number],
    entityId: string,
  ) {
    const auth = authContextOrThrow(request);

    switch (entityType) {
      case "chat_session": {
        const chatSession = await store.getChatSession(entityId);
        if (!chatSession) {
          throwApiError(request, 404, "chat_session_not_found", "Chat session was not found.");
        }
        await requireWorkspace(request, chatSession.workspaceId);
        return;
      }
      case "job": {
        const job = await store.getJob(entityId);
        if (!job) {
          throwApiError(request, 404, "job_not_found", "Job was not found.");
        }
        await requireWorkspace(request, job.workspaceId);
        return;
      }
      case "terminal_session": {
        const terminalSession = await store.getTerminalSession(entityId);
        if (!terminalSession) {
          throwApiError(request, 404, "terminal_session_not_found", "Terminal session was not found.");
        }
        await requireWorkspace(request, terminalSession.workspaceId);
        return;
      }
      case "notification": {
        const notifications = await store.listNotifications(auth.user.id);
        const notification = notifications.find((entry) => entry.id === entityId);
        if (!notification) {
          throwApiError(request, 404, "notification_not_found", "Notification was not found.");
        }
        await requireWorkspace(request, notification.workspaceId);
        return;
      }
      default:
        throwApiError(request, 400, "realtime_entity_invalid", "Realtime subscription target is invalid.");
    }
  }

  async function authenticateArtifactAccess(
    request: FastifyRequest,
    artifactId: string,
    workspaceId: string,
  ) {
    const header = request.headers.authorization;
    const authorizationToken = header?.startsWith("Bearer ") ? header.slice(7) : null;
    const previewToken =
      request.query && typeof request.query === "object" && "previewToken" in request.query
        ? String(request.query.previewToken)
        : null;
    const token = authorizationToken ?? previewToken;

    if (!token) {
      throwApiError(request, 401, "auth_missing", "Artifact access token is required.");
    }

    const verified = await jwtVerify(token, jwtSecret).catch(() => null);
    if (!verified?.payload?.sub || typeof verified.payload.sid !== "string") {
      throwApiError(request, 401, "auth_invalid", "Artifact access token is invalid or expired.");
    }

    if (previewToken) {
      if (verified.payload.typ !== "artifact_preview") {
        throwApiError(request, 401, "artifact_token_invalid", "Artifact preview token is invalid.");
      }
      if (verified.payload.art !== artifactId || verified.payload.wid !== workspaceId) {
        throwApiError(request, 403, "artifact_forbidden", "Artifact preview token does not match this artifact.");
      }
    }

    const session = await store.getSessionById(verified.payload.sid);
    if (!session || session.revokedAt || Date.parse(session.expiresAt) <= Date.now()) {
      throwApiError(request, 401, "auth_expired", "Session is no longer active.");
    }

    const user = await store.getUserById(verified.payload.sub);
    if (!user) {
      throwApiError(request, 401, "auth_invalid", "Session user does not exist.");
    }

    request.authContext = { session, user };
    await store.touchSession(session.id, request.ip, request.headers["user-agent"] ?? null);
    return request.authContext;
  }

  async function requireWorkspace(request: FastifyRequest, workspaceId: string) {
    const auth = request.authContext ?? (await authenticate(request));
    const workspace = await store.getWorkspaceById(workspaceId);
    if (!workspace) {
      throwApiError(request, 404, "workspace_not_found", "Workspace does not exist.");
    }

    const role = await store.getMembership(auth.user.id, workspaceId);
    if (!role) {
      throwApiError(request, 403, "workspace_forbidden", "You do not have access to this workspace.");
    }

    if (workspace.status === "suspended") {
      throwApiError(request, 423, "workspace_suspended", "Workspace is suspended.");
    }

    return { role, workspace };
  }

  async function requireWorkspaceAdmin(request: FastifyRequest, workspaceId: string) {
    const auth = request.authContext ?? (await authenticate(request));
    const workspace = await store.getWorkspaceById(workspaceId);
    if (!workspace) {
      throwApiError(request, 404, "workspace_not_found", "Workspace does not exist.");
    }

    const membership = await store.getMembership(auth.user.id, workspaceId);
    const isGlobalOperator = auth.user.role === "operator";
    const isWorkspaceOwner = membership === "owner";

    if (!isGlobalOperator && !isWorkspaceOwner) {
      throwApiError(request, 403, "admin_forbidden", "Workspace admin access is required.");
    }

    return {
      auth,
      isGlobalOperator,
      isWorkspaceOwner,
      membership,
      workspace,
    };
  }

  async function getWorkspaceProviderPresence(workspaceId: string) {
    const keys = await store.listProviderKeys(workspaceId);
    return new Set(keys.map((entry) => entry.providerId));
  }

  function getProjectArtifactCapability(projectType: string | null | undefined) {
    switch (projectType) {
      case "website":
        return {
          buildSupported: true,
          deploySupported: true,
          detail: "Static website projects can build signed previews and create deploy artifacts from the current mobile pipeline.",
        };
      case "cloud-service":
        return {
          buildSupported: true,
          deploySupported: true,
          detail:
            "Cloud service projects can package source snapshots into build and deploy artifacts from mobile, but Flaude still does not run a broad framework or runtime deployment target here.",
        };
      case "mobile-app":
        return {
          buildSupported: false,
          deploySupported: false,
          detail:
            "Mobile app projects keep files, chat, and terminal context on mobile, but Flaude does not produce app bundles or releases from this flow yet.",
        };
      default:
        return {
          buildSupported: false,
          deploySupported: false,
          detail: "This project type does not expose mobile build or deploy artifact support yet.",
        };
    }
  }

  function applyWorkspacePlanToProviderReadiness(
    readiness: ReturnType<typeof getProviderReadiness>,
    workspace: NonNullable<Awaited<ReturnType<FlaudeStore["getWorkspaceById"]>>>,
  ) {
    const billing = resolveBillingSummary({
      managedCreditForecastCents: 0,
      workspace,
    });

    if (
      !billing.entitlements.allowManagedProviders &&
      !readiness.workspaceByokAvailable &&
      readiness.environmentManagedAvailable
    ) {
      return {
        ...readiness,
        available: false,
        liveCallable: false,
        reasonCode: "plan_requires_byok" as const,
        requestPath: "disabled" as const,
        summary: "This workspace plan requires a workspace BYOK credential for live provider traffic.",
      };
    }

    return readiness;
  }

  function throwEntitlementFailure(
    request: FastifyRequest,
    decision: Exclude<ReturnType<typeof evaluateEntitlementAccess>, { allowed: true }>,
  ) {
    const statusCode =
      decision.code === "billing_restricted" ? 403 : 402;
    const errorCode =
      decision.code === "billing_restricted"
        ? "billing_restricted"
        : decision.code === "byok_required"
          ? "workspace_byok_required"
          : decision.code === "managed_credits_exhausted"
            ? "managed_credits_exhausted"
            : "plan_upgrade_required";

    throwApiError(request, statusCode, errorCode, decision.message, {
      billing: decision.billing,
      entitlements: decision.entitlements,
    });
  }

  async function ensureProviderReadyForWorkspace(
    request: FastifyRequest,
    workspaceId: string,
    providerId: ProviderId,
    modelId: string,
  ) {
    const [workspace, workspaceProviderPresence] = await Promise.all([
      store.getWorkspaceById(workspaceId),
      getWorkspaceProviderPresence(workspaceId),
    ]);
    if (!workspace) {
      throwApiError(request, 404, "workspace_not_found", "Workspace does not exist.");
    }
    const workspaceProviderKey = workspaceProviderPresence.has(providerId) ? "workspace-provider-key-configured" : null;
    const catalogEntry = getModelCatalog(config.providerConfig, {
      workspaceProviderKey,
    }).find((entry) => entry.providerId === providerId && entry.modelId === modelId);

    if (!catalogEntry) {
      throwApiError(request, 400, "provider_schema_mismatch", "Selected model is not in the provider catalog.", {
        modelId,
        providerId,
      });
    }

    const readiness = applyWorkspacePlanToProviderReadiness(
      getProviderReadiness(providerId, config.providerConfig, {
        workspaceProviderKey,
      }),
      workspace,
    );
    if (!readiness.available) {
      throwApiError(
        request,
        409,
        "provider_unavailable",
        "Selected provider is not ready for live traffic in this workspace.",
        {
          modelId,
          providerId,
          readiness,
        },
      );
    }

    return {
      catalogEntry,
      readiness,
    };
  }

  function getDatabaseHealth() {
    return {
      connectivityMode: config.dbConnectivityMode,
      driver: config.dbConnectivityMode === "local" ? "pglite" : "postgres",
      remote: config.dbConnectivityMode !== "local",
    } as const;
  }

  function getExecutionHealth() {
    return {
      adapterKind: config.executionConfig.adapterKind,
      allowlistEgressSupported: Boolean(config.executionConfig.managedVendor?.allowlistEgressSupported),
      executorKind: config.executionConfig.managedVendor?.executorKind ?? "local_process",
      postSpawnInputSupported:
        config.executionConfig.adapterKind === "managed_vendor" &&
        Boolean(config.executionConfig.managedVendor) &&
        (config.executionConfig.managedVendor?.executorKind ?? "local_process") === "local_process",
      ptySupported: false,
      remoteServiceConfigured: Boolean(config.executionConfig.managedVendor),
    } as const;
  }

  function getCommandClassificationOptions() {
    return {
      adapterKind: config.executionConfig.adapterKind,
      allowlistEgressSupported: Boolean(config.executionConfig.managedVendor?.allowlistEgressSupported),
      executorKind: config.executionConfig.managedVendor?.executorKind ?? "local_process",
    } as const;
  }

  function getLiveProviderTrafficPosture() {
    const runtimeMode = getRuntimeMode(config.providerConfig);
    const service = config.enableEmbeddedWorker ? "api" : "worker";
    const useVpcConnector =
      service === "api"
        ? config.deploymentPosture.apiUseVpcConnector
        : config.deploymentPosture.workerUseVpcConnector;
    const vpcEgress =
      service === "api"
        ? config.deploymentPosture.apiVpcEgress
        : config.deploymentPosture.workerVpcEgress;

    if (runtimeMode !== "live") {
      return {
        ready: false,
        reasonCode: "mock_mode",
        service,
        summary: "Runtime mode is still mock, so live provider traffic stays intentionally disabled.",
        useVpcConnector,
        vpcEgress,
      } as const;
    }

    if (!useVpcConnector) {
      return {
        ready: true,
        reasonCode: "direct_egress",
        service,
        summary: "Live provider traffic uses direct outbound internet because the runtime is not attached to the VPC connector.",
        useVpcConnector,
        vpcEgress,
      } as const;
    }

    if (vpcEgress === "private-ranges-only") {
      return {
        ready: false,
        reasonCode: "private_ranges_only",
        service,
        summary: "Live provider traffic would be blocked because VPC egress is limited to private ranges only.",
        useVpcConnector,
        vpcEgress,
      } as const;
    }

    if (config.deploymentPosture.cloudNatEnabled) {
      return {
        ready: true,
        reasonCode: "cloud_nat_enabled",
        service,
        summary: "Live provider traffic uses VPC all-traffic egress with Cloud NAT enabled.",
        useVpcConnector,
        vpcEgress,
      } as const;
    }

    return {
      ready: false,
      reasonCode: "cloud_nat_missing",
      service,
      summary: "Live provider traffic needs Cloud NAT before VPC all-traffic egress is launch-safe.",
      useVpcConnector,
      vpcEgress,
    } as const;
  }

  async function getRuntimeActivationPosture(workspaceId: string, workspaceStatus: "active" | "suspended") {
    const [workspaceProviderPresence, riskEvents] = await Promise.all([
      getWorkspaceProviderPresence(workspaceId),
      store.listRiskEvents(workspaceId, { limit: 25, status: "active" }),
    ]);
    const liveProviderTraffic = getLiveProviderTrafficPosture();
    const runtimeMode = getRuntimeMode(config.providerConfig);
    const providers = LIVE_PROVIDER_IDS.map((providerId) =>
      getProviderReadiness(providerId, config.providerConfig, {
        workspaceProviderKey: workspaceProviderPresence.has(providerId)
          ? "workspace-provider-key-configured"
          : null,
      }),
    );
    const rolloutEnabledProviders = providers.filter((provider) => provider.rolloutEnabled);

    const blockers: Array<{
      code:
        | "workspace_suspended"
        | "runtime_mock_mode"
        | "live_provider_path_blocked"
        | "no_live_provider_credentials";
      summary: string;
    }> = [];
    const warnings: Array<{
      code:
        | "direct_provider_egress"
        | "image_not_digest_pinned"
        | "recent_risk_events"
        | "workspace_byok_dependency";
      summary: string;
    }> = [];

    if (workspaceStatus === "suspended") {
      blockers.push({
        code: "workspace_suspended",
        summary: "Workspace is suspended, so live provider traffic must stay blocked until an operator reactivates it.",
      });
    }

    if (runtimeMode !== "live") {
      blockers.push({
        code: "runtime_mock_mode",
        summary: "Runtime mode is still mock, so live provider traffic is intentionally disabled in this environment.",
      });
    }

    if (runtimeMode === "live" && !liveProviderTraffic.ready) {
      blockers.push({
        code: "live_provider_path_blocked",
        summary: liveProviderTraffic.summary,
      });
    }

    if (
      !rolloutEnabledProviders.some(
        (provider) => provider.environmentManagedAvailable || provider.workspaceByokAvailable,
      )
    ) {
      blockers.push({
        code: "no_live_provider_credentials",
        summary:
          "No rollout-enabled provider has a workspace BYOK or platform-managed credential available for this workspace.",
      });
    }

    if (runtimeMode === "live" && liveProviderTraffic.reasonCode === "direct_egress") {
      warnings.push({
        code: "direct_provider_egress",
        summary: "Live providers are reachable, but traffic uses direct internet egress instead of the VPC path.",
      });
    }

    if (config.deploymentPosture.imageReferenceMode !== "digest") {
      warnings.push({
        code: "image_not_digest_pinned",
        summary: "Deploy image references are not digest pinned, so rollbacks and provenance are less deterministic.",
      });
    }

    const recentRiskEvents = riskEvents.filter(
      (event) => Date.now() - Date.parse(event.createdAt) <= ACTIVATION_RISK_WINDOW_HOURS * 60 * 60 * 1000,
    );
    const unresolvedRecentRiskEvents = recentRiskEvents.filter((event) => event.status !== "resolved");
    const riskSummary = {
      blockingActions: unresolvedRecentRiskEvents.filter(
        (event) => event.action === "block" || event.action === "suspend",
      ).length,
      criticalCount: unresolvedRecentRiskEvents.filter((event) => event.severity === "critical").length,
      highOrHigherCount: unresolvedRecentRiskEvents.filter(
        (event) => event.severity === "high" || event.severity === "critical",
      ).length,
      latestAt: unresolvedRecentRiskEvents[0]?.createdAt ?? null,
      windowHours: ACTIVATION_RISK_WINDOW_HOURS,
    };

    if (riskSummary.highOrHigherCount > 0) {
      warnings.push({
        code: "recent_risk_events",
        summary:
          riskSummary.criticalCount > 0
            ? `Critical risk events were recorded in the last ${ACTIVATION_RISK_WINDOW_HOURS} hours. Review them before expanding live traffic.`
            : `High-severity risk events were recorded in the last ${ACTIVATION_RISK_WINDOW_HOURS} hours. Review them before expanding live traffic.`,
      });
    }

    if (
      runtimeMode === "live" &&
      providers.some((provider) => provider.workspaceByokAvailable) &&
      !providers.some((provider) => provider.environmentManagedAvailable)
    ) {
      warnings.push({
        code: "workspace_byok_dependency",
        summary: "This workspace can reach live providers only through BYOK today; no platform-managed provider key is active.",
      });
    }

    return {
      blockers,
      liveCallableProviderCount: providers.filter((provider) => provider.liveCallable).length,
      liveReady: blockers.length === 0,
      managedProviderCount: providers.filter((provider) => provider.environmentManagedAvailable).length,
      providers: providers.map((provider) => ({
        credentialSource: provider.credentialSource,
        environmentManagedAvailable: provider.environmentManagedAvailable,
        liveCallable: provider.liveCallable,
        providerId: provider.providerId,
        reasonCode: provider.reasonCode,
        rolloutEnabled: provider.rolloutEnabled,
        summary: provider.summary,
        workspaceByokAvailable: provider.workspaceByokAvailable,
      })),
      riskSummary,
      warnings,
      workspaceByokProviderCount: providers.filter((provider) => provider.workspaceByokAvailable).length,
    };
  }

  function ensureStepUp(request: FastifyRequest) {
    const session = request.authContext?.session;
    if (!session?.stepUpUntil || Date.parse(session.stepUpUntil) <= Date.now()) {
      throwApiError(request, 403, "step_up_required", "Fresh step-up auth is required for this action.");
    }
  }

  function parseRiskResolutionNote(request: FastifyRequest) {
    const body =
      request.body && typeof request.body === "object" && !Array.isArray(request.body)
        ? (request.body as Record<string, unknown>)
        : {};
    const resolutionNote = typeof body.resolutionNote === "string" ? body.resolutionNote.trim() : "";

    if (resolutionNote.length > 240) {
      throwApiError(
        request,
        400,
        "risk_resolution_note_invalid",
        "Resolution note must be 240 characters or fewer.",
      );
    }

    return resolutionNote;
  }

  async function withIdempotency<T extends Record<string, unknown>>(
    request: FastifyRequest,
    scope: string,
    body: unknown,
    action: () => Promise<T>,
  ) {
    const key = request.headers["idempotency-key"];
    if (!key || Array.isArray(key)) {
      return action();
    }

    const requestHash = createHash("sha256").update(JSON.stringify(body ?? {})).digest("hex");
    const maxWaitAttempts = 40;

    for (let attempt = 0; attempt < maxWaitAttempts; attempt += 1) {
      const begin = await store.beginIdempotency(scope, key, requestHash);

      if (begin.state === "completed") {
        return begin.responseJson as T;
      }

      if (begin.state === "mismatch") {
        throwApiError(
          request,
          409,
          "idempotency_key_reused_with_different_request",
          "This idempotency key was already used for a different request payload.",
        );
      }

      if (begin.state === "claimed") {
        try {
          const response = await action();
          await store.completeIdempotency(scope, key, requestHash, response);
          return response;
        } catch (error) {
          await store.releaseIdempotency(scope, key, requestHash);
          throw error;
        }
      }

      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    throwApiError(
      request,
      409,
      "idempotency_in_progress",
      "A matching request is already in progress. Retry shortly.",
      undefined,
      true,
    );
  }

  function getUsageForecast(summary: Awaited<ReturnType<FlaudeStore["getUsageSummary"]>>) {
    if (!summary) {
      return {
        forecastCostCents: 0,
        managedCreditForecastCents: 0,
        forecastTokens: 0,
      };
    }

    const pendingEstimatedCostCents =
      typeof summary.pendingEstimatedCostCents === "number"
        ? summary.pendingEstimatedCostCents
        : Math.max(summary.estimatedCostCents - summary.settledCostCents, 0);
    const pendingEstimatedTokens =
      typeof summary.pendingEstimatedTokens === "number"
        ? summary.pendingEstimatedTokens
        : Math.max(summary.estimatedTokens - summary.settledTokens, 0);

    return {
      forecastCostCents: summary.settledCostCents + pendingEstimatedCostCents,
      managedCreditForecastCents: summary.managedCreditCommittedCents,
      forecastTokens: summary.settledTokens + pendingEstimatedTokens,
    };
  }

  async function reverseUsageEstimateOnEnqueueFailure(usageEntryId: string, error: unknown) {
    if (!usageEntryId) {
      return;
    }

    await store.settleUsageEntry(usageEntryId, 0, 0, "reversed", {
      enqueueFailureCode:
        error && typeof error === "object" && "code" in error && typeof error.code === "string"
          ? error.code
          : "enqueue_failed",
      settlementSource: "enqueue_failed",
    });
  }

  function throwApiError(
    request: FastifyRequest,
    statusCode: number,
    code: string,
    message: string,
    details?: Record<string, unknown>,
    retryable = false,
  ): never {
    const error = new Error(message) as Error & {
      details?: Record<string, unknown>;
      retryable?: boolean;
      statusCode?: number;
      code?: string;
    };
    error.code = code;
    error.details = details;
    error.retryable = retryable;
    error.statusCode = statusCode;
    throw error;
  }

  app.setErrorHandler((error, request, reply) => {
    const errorShape =
      error && typeof error === "object"
        ? (error as {
            code?: string;
            details?: Record<string, unknown>;
            message?: string;
            retryable?: boolean;
            statusCode?: number;
          })
        : {};
    const statusCode = typeof errorShape.statusCode === "number" ? errorShape.statusCode : 500;
    reply.code(statusCode).send({
      error: {
        code: typeof errorShape.code === "string" ? errorShape.code : "internal_error",
        details: typeof errorShape.details === "object" ? errorShape.details : undefined,
        message: typeof errorShape.message === "string" ? errorShape.message : "Unexpected server error.",
        requestId: request.id,
        retryable: Boolean(errorShape.retryable),
      },
    });
  });

  function escapeHtml(value: string) {
    return value
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function renderLegalPage(input: {
    title: string;
    description: string;
    body: string[];
    callout?: { label: string; href: string };
  }) {
    const bodyHtml = input.body.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("\n");
    const calloutHtml = input.callout
      ? `<p><a href="${escapeHtml(input.callout.href)}">${escapeHtml(input.callout.label)}</a></p>`
      : "";

    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(input.title)}</title>
    <meta name="description" content="${escapeHtml(input.description)}" />
    <style>
      :root {
        color-scheme: light;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      body {
        margin: 0;
        background: #f5f2eb;
        color: #201a14;
      }
      main {
        max-width: 760px;
        margin: 0 auto;
        padding: 40px 20px 56px;
      }
      h1 {
        font-size: 2rem;
        margin-bottom: 0.5rem;
      }
      p {
        line-height: 1.6;
      }
      .card {
        margin-top: 24px;
        padding: 20px;
        border-radius: 20px;
        background: rgba(255, 255, 255, 0.85);
        border: 1px solid rgba(32, 26, 20, 0.1);
      }
      a {
        color: #7b311c;
      }
    </style>
  </head>
  <body>
    <main>
      <h1>${escapeHtml(input.title)}</h1>
      <p>${escapeHtml(input.description)}</p>
      <section class="card">
        ${bodyHtml}
        ${calloutHtml}
      </section>
    </main>
  </body>
</html>`;
  }

  app.get("/health", async () => ({
    artifactStore: config.artifactStoreConfig.mode,
    database: getDatabaseHealth(),
    execution: getExecutionHealth(),
    notifications: {
      receiptTracking: true,
    },
    ok: true,
    runtimeMode: getRuntimeMode(config.providerConfig),
    worker: config.enableEmbeddedWorker ? "embedded" : "external",
  }));

  app.get("/privacy", async (_request, reply) => {
    reply.type("text/html; charset=utf-8").send(
      renderLegalPage({
        body: [
          "Flaude is an invited-beta mobile workspace companion. We store account, workspace, session, usage, and execution records needed to operate the product, support invited teams, and investigate failures or policy events.",
          "Live AI requests send the message and the context needed to answer it to the selected provider. Provider disclosure acknowledgement is recorded per user, workspace, and provider so support and operators can verify what the user accepted.",
          "Account creation and in-app deletion both exist inside the app. If you need an outside-the-app deletion route for store policy or support reasons, use the Account Deletion page linked below and email support from the address tied to your Flaude account.",
        ],
        callout: {
          href: "/account-deletion",
          label: "Open the Account Deletion page",
        },
        description: "Privacy posture for the Flaude invited beta.",
        title: "Flaude Privacy Policy",
      }),
    );
  });

  app.get("/terms", async (_request, reply) => {
    reply.type("text/html; charset=utf-8").send(
      renderLegalPage({
        body: [
          "Flaude is shipping as an invited beta. The mobile app is a workspace companion for chat, constrained CLI work, project files, and narrow build or deploy flows. It is not a general remote desktop or an unrestricted shell.",
          "Certain capabilities remain gated or operator-assisted, including managed-provider access for approved workspaces, some build or deploy paths, and beta support follow-up. Billing remains outside the app in the current invited-beta posture unless your workspace has been explicitly approved for managed credits.",
          "If you need to request account deletion without using the app, the Account Deletion page provides the outside-the-app route expected for store review and support handling.",
        ],
        callout: {
          href: "/account-deletion",
          label: "Read the Account Deletion route",
        },
        description: "Terms for the Flaude invited beta.",
        title: "Flaude Terms of Service",
      }),
    );
  });

  app.get("/account-deletion", async (_request, reply) => {
    reply.type("text/html; charset=utf-8").send(
      renderLegalPage({
        body: [
          "You can delete your account in the app from More > Delete account. That path permanently removes the account and signs the current device out.",
          "If you need to initiate deletion outside the app, email support@flaude.app from the address tied to your Flaude account with the subject line 'Flaude account deletion request'. Operators will verify the request and complete deletion manually for the invited-beta workspace.",
          "This outside-the-app route exists for invited-beta support and store-review posture. Workspace records needed for security, fraud prevention, or legal obligations may be retained only as long as required by those obligations.",
        ],
        callout: {
          href: "mailto:support@flaude.app?subject=Flaude%20account%20deletion%20request",
          label: "Email support to request deletion",
        },
        description: "Outside-the-app account deletion route for Flaude.",
        title: "Flaude Account Deletion",
      }),
    );
  });

  app.get("/v1/admin/workspaces/:id/runtime-posture", async (request) => {
    const workspaceId = String((request.params as { id: string }).id);
    const admin = await requireWorkspaceAdmin(request, workspaceId);
    ensureStepUp(request);
    const activation = await getRuntimeActivationPosture(workspaceId, admin.workspace.status);

    return {
      activation,
      artifactStore: config.artifactStoreConfig.mode,
      database: getDatabaseHealth(),
      execution: getExecutionHealth(),
      liveProviderTraffic: getLiveProviderTrafficPosture(),
      rollout: {
        apiUseVpcConnector: config.deploymentPosture.apiUseVpcConnector,
        apiVpcEgress: config.deploymentPosture.apiVpcEgress,
        cloudNatEnabled: config.deploymentPosture.cloudNatEnabled,
        imageReferenceMode: config.deploymentPosture.imageReferenceMode,
        workerUseVpcConnector: config.deploymentPosture.workerUseVpcConnector,
        workerVpcEgress: config.deploymentPosture.workerVpcEgress,
      },
      runtimeMode: getRuntimeMode(config.providerConfig),
      worker: config.enableEmbeddedWorker ? "embedded" : "external",
      workspace: {
        id: admin.workspace.id,
        status: admin.workspace.status,
      },
    };
  });

  app.get("/v1/admin/workspaces/:id/audit-events", async (request) => {
    const workspaceId = String((request.params as { id: string }).id);
    await requireWorkspaceAdmin(request, workspaceId);
    ensureStepUp(request);

    const limitParam = getQueryParam(request, "limit", null);
    const cursor = getQueryParam(request, "cursor", null) || null;
    const entityTypeParam = getQueryParam(request, "entityType", null) || null;
    const eventTypeParam = getQueryParam(request, "eventType", null) || null;
    const limit = limitParam ? Number(limitParam) : 50;

    if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
      throwApiError(request, 400, "audit_limit_invalid", "Audit-event limit must be an integer between 1 and 200.");
    }

    if (cursor && Number.isNaN(Date.parse(cursor))) {
      throwApiError(request, 400, "audit_cursor_invalid", "Audit-event cursor must be an ISO timestamp.");
    }

    const entityType =
      entityTypeParam && ADMIN_AUDIT_ENTITY_TYPES.includes(entityTypeParam as (typeof ADMIN_AUDIT_ENTITY_TYPES)[number])
        ? (entityTypeParam as StreamEvent["entityType"])
        : null;
    if (entityTypeParam && !entityType) {
      throwApiError(
        request,
        400,
        "audit_entity_type_invalid",
        "Audit entity type must be one of chat_session, job, notification, or terminal_session.",
      );
    }

    const parsedEventType = eventTypeParam ? eventTypeSchema.safeParse(eventTypeParam) : null;
    if (eventTypeParam && !parsedEventType?.success) {
      throwApiError(request, 400, "audit_event_type_invalid", "Audit event type is not supported.");
    }

    const auditEvents = await store.listWorkspaceEvents(workspaceId, {
      chatSessionId: getQueryParam(request, "chatSessionId", null) || null,
      correlationId: getQueryParam(request, "correlationId", null) || null,
      cursor,
      entityType,
      eventType: parsedEventType?.success ? parsedEventType.data : null,
      jobId: getQueryParam(request, "jobId", null) || null,
      limit,
      projectId: getQueryParam(request, "projectId", null) || null,
      requestId: getQueryParam(request, "requestId", null) || null,
      terminalSessionId: getQueryParam(request, "terminalSessionId", null) || null,
    });

    return {
      auditEvents: auditEvents.map((event) => toAdminAuditEvent(event)),
      nextCursor: auditEvents.length === limit ? auditEvents[auditEvents.length - 1]?.createdAt ?? null : null,
    };
  });

  app.get("/v1/auth/providers", async () => {
    return {
      providers: resolveAuthProviderSupport(config.authConfig),
    };
  });

  app.post("/v1/auth/apple", async (request) => {
    if (!config.authConfig.appleAudience) {
      throwApiError(
        request,
        503,
        "auth_provider_unavailable",
        "Sign in with Apple is not configured for this backend yet.",
      );
    }

    const body = parseBody(request.body, {
      deviceId: "deviceId",
      displayName: "displayName",
      identityToken: "identityToken",
      nonce: "nonce",
    });

    const nonce = typeof body.nonce === "string" ? body.nonce : null;
    const identity = await verifyAppleIdentityToken(String(body.identityToken), config.authConfig, nonce);
    const response = await issueProviderSession({
      deviceId: String(body.deviceId),
      displayName: typeof body.displayName === "string" ? body.displayName : null,
      identity,
      request,
    });

    return response;
  });

  app.post("/v1/auth/google", async (request) => {
    if (!config.authConfig.googleAudiences.length) {
      throwApiError(
        request,
        503,
        "auth_provider_unavailable",
        "Google sign-in is not configured for this backend yet.",
      );
    }

    const body = parseBody(request.body, {
      deviceId: "deviceId",
      displayName: "displayName",
      identityToken: "identityToken",
      nonce: "nonce",
    });

    const nonce = typeof body.nonce === "string" ? body.nonce : null;
    const identity = await verifyGoogleIdentityToken(String(body.identityToken), config.authConfig, nonce);
    const response = await issueProviderSession({
      deviceId: String(body.deviceId),
      displayName: typeof body.displayName === "string" ? body.displayName : null,
      identity,
      request,
    });

    return response;
  });

  app.post("/v1/auth/register", async (request) => {
    const body = parseBody(request.body, {
      deviceId: "deviceId",
      email: "email",
      name: "name",
      password: "password",
    });

    const user = await store.registerUser({
      email: String(body.email),
      name: String(body.name),
      passwordHash: hashPassword(String(body.password)),
    });

    const workspace = await store.createWorkspace({
      name: `${user.name}'s Workspace`,
      ownerUserId: user.id,
    });
    const project = await store.seedStarterProject(workspace.id);
    const tokens = await issueTokens(
      user,
      String(body.deviceId),
      request.ip,
      request.headers["user-agent"] ?? null,
    );

    return {
      currentWorkspaceId: workspace.id,
      project,
      tokens,
      user,
      workspaces: [workspace],
    };
  });

  app.post("/v1/auth/login", async (request) => {
    const body = parseBody(request.body, {
      deviceId: "deviceId",
      email: "email",
      password: "password",
    });

    request.log.trace({
      requestId: request.id,
    }, "auth login attempt");

    const existing = await store.getUserByEmail(String(body.email));
    if (!existing || !verifyPassword(String(body.password), existing.passwordHash)) {
      request.log.warn({ requestId: request.id }, "auth login failed");
      throwApiError(request, 401, "auth_invalid", "Email or password was incorrect.");
    }

    const workspaces = await store.listWorkspacesForUser(existing.user.id);
    const starterWorkspace = workspaces[0] ?? (await store.createWorkspace({
      name: `${existing.user.name}'s Workspace`,
      ownerUserId: existing.user.id,
    }));

    await store.seedStarterProject(starterWorkspace.id);
    const tokens = await issueTokens(
      existing.user,
      String(body.deviceId),
      request.ip,
      request.headers["user-agent"] ?? null,
    );

    request.log.trace({
      requestId: request.id,
      userId: existing.user.id,
      workspaceId: starterWorkspace.id,
    }, "auth login succeeded");

    return {
      currentWorkspaceId: starterWorkspace.id,
      tokens,
      user: existing.user,
      workspaces: await store.listWorkspacesForUser(existing.user.id),
    };
  });

  app.post("/v1/auth/refresh", async (request) => {
    const body = parseBody(request.body, {
      deviceId: "deviceId",
      refreshToken: "refreshToken",
    });
    const session = await store.getSessionByRefreshToken(String(body.refreshToken));
    if (!session || session.revokedAt || Date.parse(session.expiresAt) <= Date.now()) {
      throwApiError(request, 401, "auth_expired", "Refresh token is no longer valid.");
    }

    if (session.deviceId !== String(body.deviceId)) {
      throwApiError(request, 401, "auth_invalid", "Refresh token does not match this device.");
    }

    const user = await store.getUserById(session.userId);
    if (!user) {
      throwApiError(request, 401, "auth_invalid", "Session user does not exist.");
    }

    const nextRefreshToken = `refresh_${randomUUID()}_${randomUUID()}`;
    const nextExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    await store.rotateSessionRefreshToken(session.id, nextRefreshToken, nextExpiry);
    const refreshedSession = await store.getSessionById(session.id);
    if (!refreshedSession) {
      throwApiError(request, 500, "session_missing", "Session could not be refreshed.");
    }

    return {
      accessToken: await signAccessToken(user, refreshedSession),
      deviceId: refreshedSession.deviceId,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      refreshToken: nextRefreshToken,
      sessionId: refreshedSession.id,
    };
  });

  app.post("/v1/auth/logout", async (request) => {
    const auth = await authenticate(request);
    await store.revokeSession(auth.session.id);
    return { ok: true };
  });

  app.post("/v1/auth/step-up", async (request) => {
    const auth = await authenticate(request);
    const body = parseBody(request.body, { password: "password" });
    const userAuth = await store.getUserAuthById(auth.user.id);
    if (!userAuth || !verifyPassword(String(body.password), userAuth.passwordHash)) {
      throwApiError(request, 401, "auth_invalid", "Password confirmation failed.");
    }

    const stepUpUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    await store.markSessionStepUp(auth.session.id, stepUpUntil);
    return { ok: true, stepUpUntil };
  });

  app.get("/v1/me", async (request) => {
    const auth = await authenticate(request);
    const workspaces = await store.listWorkspacesForUser(auth.user.id);
    return {
      currentWorkspaceId: workspaces[0]?.id ?? null,
      session: {
        deviceId: auth.session.deviceId,
        expiresAt: auth.session.expiresAt,
        sessionId: auth.session.id,
        stepUpUntil: auth.session.stepUpUntil,
      },
      user: auth.user,
      workspaces,
    };
  });

  app.delete("/v1/account", async (request) => {
    const auth = await authenticate(request);
    await store.deleteUserAccount(auth.user.id);
    return { ok: true };
  });

  app.get("/v1/catalog/providers", async (request) => {
    const workspaceId = getQueryParam(request, "workspaceId", null);
    let workspace: Awaited<ReturnType<FlaudeStore["getWorkspaceById"]>> | null = null;
    let workspaceProviderPresence: Set<ProviderId> | null = null;
    if (workspaceId) {
      await authenticate(request);
      await requireWorkspace(request, workspaceId);
      [workspace, workspaceProviderPresence] = await Promise.all([
        store.getWorkspaceById(workspaceId),
        getWorkspaceProviderPresence(workspaceId),
      ]);
    }

    return {
      runtimeMode: getRuntimeMode(config.providerConfig),
      providers: getModelCatalog(config.providerConfig).map((model) => {
        const readiness = workspace
          ? applyWorkspacePlanToProviderReadiness(
              getProviderReadiness(model.providerId, config.providerConfig, {
                workspaceProviderKey:
                  workspaceProviderPresence?.has(model.providerId) ? "workspace-provider-key-configured" : null,
              }),
              workspace,
            )
          : getProviderReadiness(model.providerId, config.providerConfig, {
              workspaceProviderKey:
                workspaceProviderPresence?.has(model.providerId) ? "workspace-provider-key-configured" : null,
            });

        return {
          ...model,
          credentialSource: readiness.credentialSource,
          readiness,
          status: readiness.available ? model.status : "disabled",
        };
      }),
    };
  });

  app.get("/v1/workspaces", async (request) => {
    const auth = await authenticate(request);
    return {
      workspaces: await store.listWorkspacesForUser(auth.user.id),
    };
  });

  app.post("/v1/workspaces", async (request) => {
    const auth = await authenticate(request);
    const body = parseBody(request.body, { name: "name" });

    const response = await withIdempotency(request, `workspace:${auth.user.id}`, body, async () => {
      const workspace = await store.createWorkspace({
        name: String(body.name),
        ownerUserId: auth.user.id,
      });
      const project = await store.seedStarterProject(workspace.id);
      return { project, workspace };
    });

    return response;
  });

  app.get("/v1/workspaces/:id/overview", async (request) => {
    const auth = await authenticate(request);
    const workspaceId = getRouteParam(request, "id");
    const { workspace } = await requireWorkspace(request, workspaceId);
    const [projects, jobs, chatSessions, terminalSessions, usageSummary, notifications] = await Promise.all([
      store.listProjects(workspace.id),
      store.listJobs(workspace.id),
      store.listChatSessions(workspace.id),
      store.listTerminalSessions(workspace.id, { includeArchived: false, limit: 20 }),
      store.getUsageSummary(workspace.id),
      store.listNotifications(auth.user.id, workspace.id),
    ]);

    return {
      chatSessions,
      jobs: jobs.map((job) => toApiJob(job)),
      notifications: notifications.slice(0, 10),
      projects,
      terminalSessions,
      usageSummary,
      workspace,
    };
  });

  app.post("/v1/workspaces/:id/activation-events", async (request) => {
    const auth = await authenticate(request);
    const workspaceId = getRouteParam(request, "id");
    await requireWorkspace(request, workspaceId);
    const body =
      request.body && typeof request.body === "object" && !Array.isArray(request.body)
        ? (request.body as Record<string, unknown>)
        : {};
    const checkpoint = typeof body.checkpoint === "string" ? body.checkpoint.trim() : "";
    const detail = typeof body.detail === "string" ? body.detail.trim() : null;
    const surface = typeof body.surface === "string" ? body.surface.trim() : null;
    const allowedCheckpoints = new Set([
      "auth.signed_in",
      "workspace.activation_viewed",
      "workspace.blocked_viewed",
      "provider_setup_viewed",
      "provider_key_saved",
      "chat.first_started",
      "cli.first_started",
      "project.first_opened",
      "support.report_opened",
    ]);

    if (!checkpoint || !allowedCheckpoints.has(checkpoint)) {
      throwApiError(
        request,
        400,
        "activation_checkpoint_invalid",
        "Activation checkpoint is not supported.",
      );
    }

    await appendAuditEvent({
      auditContext: {
        requestId: request.id,
        userId: auth.user.id,
      },
      entityId: workspaceId,
      entityType: "workspace",
      eventType: "workspace.activation_checkpoint",
      payload: {
        checkpoint,
        detail,
        surface,
      },
      workspaceId,
    });

    return { ok: true };
  });

  app.get("/v1/workspaces/:id/ai-disclosures", async (request) => {
    const auth = await authenticate(request);
    const workspaceId = getRouteParam(request, "id");
    await requireWorkspace(request, workspaceId);

    return {
      acknowledgements: await store.listAiDisclosureAcknowledgements(auth.user.id, workspaceId),
    };
  });

  app.post("/v1/workspaces/:id/ai-disclosures", async (request) => {
    const auth = await authenticate(request);
    const workspaceId = getRouteParam(request, "id");
    await requireWorkspace(request, workspaceId);
    const body = parseBody(request.body, {
      credentialSource: "credentialSource",
      modelId: "modelId",
      modelLabel: "modelLabel",
      providerId: "providerId",
      providerLabel: "providerLabel",
      requestPath: "requestPath",
      threadLabel: "threadLabel",
    });

    if (!["environment_managed", "workspace_byok", "mock", "unavailable"].includes(String(body.credentialSource))) {
      throwApiError(
        request,
        400,
        "ai_disclosure_credential_source_invalid",
        "Disclosure credential source is invalid.",
      );
    }

    if (!["disabled", "live", "mock"].includes(String(body.requestPath))) {
      throwApiError(request, 400, "ai_disclosure_request_path_invalid", "Disclosure request path is invalid.");
    }

    const acknowledgement = await store.acknowledgeAiDisclosure({
      credentialSource: String(body.credentialSource) as
        | "environment_managed"
        | "workspace_byok"
        | "mock"
        | "unavailable",
      lastDeviceId: auth.session.deviceId,
      modelId: String(body.modelId),
      modelLabel: String(body.modelLabel),
      providerId: String(body.providerId) as ProviderId,
      providerLabel: String(body.providerLabel),
      requestPath: String(body.requestPath) as "disabled" | "live" | "mock",
      threadLabel: String(body.threadLabel),
      userId: auth.user.id,
      workspaceId,
    });

    await appendAuditEvent({
      auditContext: {
        requestId: request.id,
        userId: auth.user.id,
      },
      entityId: workspaceId,
      entityType: "workspace",
      eventType: "workspace.ai_disclosure_acknowledged",
      payload: {
        acknowledgedAt: acknowledgement.acknowledgedAt,
        credentialSource: acknowledgement.credentialSource,
        modelId: acknowledgement.modelId,
        providerId: acknowledgement.providerId,
        requestPath: acknowledgement.requestPath,
      },
      workspaceId,
    });

    return {
      acknowledgement,
    };
  });

  app.get("/v1/jobs", async (request) => {
    await authenticate(request);
    const workspaceId = getQueryParam(request, "workspaceId");
    await requireWorkspace(request, workspaceId);
    const statusFilter = getQueryParam(request, "status", null);
    const limit = Number.parseInt(getQueryParam(request, "limit", "50"), 10);
    const jobs = await store.listJobs(workspaceId);
    return {
      jobs: jobs
        .filter((job) => (statusFilter ? job.status === statusFilter : true))
        .slice(0, Number.isFinite(limit) ? Math.max(1, Math.min(limit, 100)) : 50)
        .map((job) => toApiJob(job)),
    };
  });

  app.get("/v1/projects", async (request) => {
    await authenticate(request);
    const workspaceId = getQueryParam(request, "workspaceId");
    await requireWorkspace(request, workspaceId);
    return {
      projects: await store.listProjects(workspaceId),
    };
  });

  app.post("/v1/projects", async (request) => {
    const auth = await authenticate(request);
    const body = parseBody(request.body, {
      name: "name",
      type: "type",
      workspaceId: "workspaceId",
    });
    await requireWorkspace(request, String(body.workspaceId));

    const response = await withIdempotency(
      request,
      `project:${body.workspaceId}`,
      body,
      async () => {
        const project = await store.createProject({
          name: String(body.name),
          type: String(body.type) as "website" | "cloud-service" | "mobile-app",
          workspaceId: String(body.workspaceId),
        });

        if (project.type === "website") {
          await store.upsertProjectFile(
            project.id,
            "index.html",
            `<!doctype html><html><body><h1>${project.name}</h1><p>Created from Flaude mobile.</p></body></html>`,
          );
        }

        await store.createNotification({
          workspaceId: project.workspaceId,
          userId: auth.user.id,
          title: "Project created",
          body: `Project '${project.name}' is ready.`,
          kind: "job",
          entityType: "workspace",
          entityId: project.workspaceId,
          payload: {
            path: `/project/${encodeURIComponent(project.id)}`,
            projectId: project.id,
            screen: "project",
            workspaceId: project.workspaceId,
          },
        });

        return { project };
      },
    );

    return response;
  });

  app.get("/v1/projects/:id", async (request) => {
    await authenticate(request);
    const project = await store.getProject(getRouteParam(request, "id"));
    if (!project) {
      throwApiError(request, 404, "project_not_found", "Project does not exist.");
    }
    await requireWorkspace(request, project.workspaceId);
    return {
      artifacts: await store.listArtifacts(project.id),
      files: await store.listProjectFileSummaries(project.id),
      project,
    };
  });

  app.get("/v1/projects/:id/files/content", async (request) => {
    await authenticate(request);
    const project = await store.getProject(getRouteParam(request, "id"));
    if (!project) {
      throwApiError(request, 404, "project_not_found", "Project does not exist.");
    }
    await requireWorkspace(request, project.workspaceId);

    const path = getQueryParam(request, "path", null);
    if (!path) {
      throwApiError(request, 400, "path_required", "A project file path is required.");
    }

    const file = await store.getProjectFile(project.id, path);
    if (!file) {
      throwApiError(request, 404, "project_file_not_found", "Project file does not exist.");
    }

    return { file };
  });

  app.post("/v1/projects/:id/files", async (request) => {
    await authenticate(request);
    const project = await store.getProject(getRouteParam(request, "id"));
    if (!project) {
      throwApiError(request, 404, "project_not_found", "Project does not exist.");
    }
    await requireWorkspace(request, project.workspaceId);
    const body = parseBody(request.body, { content: "content", path: "path" });

    const response = await withIdempotency(
      request,
      `project-file:${project.id}`,
      body,
      async () => ({
        file: await store.upsertProjectFile(project.id, String(body.path), String(body.content)),
      }),
    );

    return response;
  });

  app.post("/v1/chat/sessions", async (request) => {
    await authenticate(request);
    const body = parseBody(request.body, {
      modelId: "modelId",
      providerId: "providerId",
      title: "title",
      workspaceId: "workspaceId",
    });
    const projectId = typeof (body as Record<string, unknown>).projectId === "string" ? String((body as Record<string, unknown>).projectId) : null;
    const workspaceId = String(body.workspaceId);
    const providerId = String(body.providerId) as ProviderId;
    const modelId = String(body.modelId);
    const conversationMode =
      (body as Record<string, unknown>).conversationMode === "fast" ? "fast" : "planning";
    const { workspace } = await requireWorkspace(request, workspaceId);
    const { readiness } = await ensureProviderReadyForWorkspace(request, workspaceId, providerId, modelId);
    const usageSummary = await store.getUsageSummary(workspaceId);
    const entitlement = evaluateEntitlementAccess({
      action: "chat",
      credentialSource: readiness.credentialSource,
      managedCreditForecastCents: getUsageForecast(usageSummary).managedCreditForecastCents,
      workspace,
    });
    if (!entitlement.allowed) {
      throwEntitlementFailure(request, entitlement);
    }

    const response = await withIdempotency(
      request,
      `chat-session:${body.workspaceId}`,
      body,
      async () => ({
        chatSession: await store.createChatSession({
          conversationMode,
          modelId,
          projectId,
          providerId,
          title: String(body.title),
          workspaceId,
        }),
      }),
    );

    return response;
  });

  app.patch("/v1/chat/sessions/:id", async (request) => {
    await authenticate(request);
    const chatSession = await store.getChatSession(getRouteParam(request, "id"));
    if (!chatSession) {
      throwApiError(request, 404, "chat_not_found", "Chat session does not exist.");
    }

    const { workspace } = await requireWorkspace(request, chatSession.workspaceId);
    const body = parseBody(request.body, {});
    const nextProviderId =
      typeof (body as Record<string, unknown>).providerId === "string"
        ? (String((body as Record<string, unknown>).providerId) as ProviderId)
        : chatSession.providerId;
    const nextModelId =
      typeof (body as Record<string, unknown>).modelId === "string"
        ? String((body as Record<string, unknown>).modelId)
        : chatSession.modelId;
    const nextConversationMode: ConversationMode =
      (body as Record<string, unknown>).conversationMode === "fast"
        ? "fast"
        : (body as Record<string, unknown>).conversationMode === "planning"
          ? "planning"
          : chatSession.conversationMode;

    const changingModel = nextProviderId !== chatSession.providerId || nextModelId !== chatSession.modelId;
    const changingConversationMode = nextConversationMode !== chatSession.conversationMode;

    if (!changingModel && !changingConversationMode) {
      return { chatSession };
    }

    if (changingModel) {
      const { readiness } = await ensureProviderReadyForWorkspace(request, chatSession.workspaceId, nextProviderId, nextModelId);
      const usageSummary = await store.getUsageSummary(chatSession.workspaceId);
      const entitlement = evaluateEntitlementAccess({
        action: "chat",
        credentialSource: readiness.credentialSource,
        managedCreditForecastCents: getUsageForecast(usageSummary).managedCreditForecastCents,
        workspace,
      });
      if (!entitlement.allowed) {
        throwEntitlementFailure(request, entitlement);
      }
    }

    const updatedChatSession = await store.updateChatSession(chatSession.id, {
      conversationMode: nextConversationMode,
      modelId: nextModelId,
      providerId: nextProviderId,
    });

    return {
      chatSession: updatedChatSession ?? chatSession,
    };
  });

  app.get("/v1/chat/sessions/:id", async (request) => {
    await authenticate(request);
    const chatSession = await store.getChatSession(getRouteParam(request, "id"));
    if (!chatSession) {
      throwApiError(request, 404, "chat_not_found", "Chat session does not exist.");
    }
    await requireWorkspace(request, chatSession.workspaceId);
    return {
      chatSession,
      messages: await store.listChatMessages(chatSession.id),
    };
  });

  app.post("/v1/chat/sessions/:id/messages", async (request) => {
    const auth = await authenticate(request);
    const chatSession = await store.getChatSession(getRouteParam(request, "id"));
    if (!chatSession) {
      throwApiError(request, 404, "chat_not_found", "Chat session does not exist.");
    }

    const { workspace } = await requireWorkspace(request, chatSession.workspaceId);
    const { readiness } = await ensureProviderReadyForWorkspace(
      request,
      workspace.id,
      chatSession.providerId,
      chatSession.modelId,
    );
    if (chatSession.providerId !== "mock" && readiness.requestPath === "live") {
      const acknowledgement = await store.getAiDisclosureAcknowledgement(
        auth.user.id,
        workspace.id,
        chatSession.providerId,
      );
      if (!acknowledgement) {
        throwApiError(
          request,
          409,
          "ai_disclosure_required",
          "Accept the AI provider disclosure before sending live prompts to this provider.",
          {
            providerId: chatSession.providerId,
            requestPath: readiness.requestPath,
            workspaceId: workspace.id,
          },
        );
      }
    }
    const body = parseBody(request.body, { content: "content" });
    const content = String(body.content);

    const response = await withIdempotency(
      request,
      `chat-message:${chatSession.id}`,
      body,
      async () => {
        const correlationId = createCorrelationId();
        const historyLimit = getConversationModeHistoryLimit(chatSession.conversationMode);
        const historyLookback = getConversationModeSummaryLookback(chatSession.conversationMode);
        const history = await store.listRecentChatMessages(chatSession.id, historyLimit + historyLookback);
        const estimate = estimateChatRequestUsage({
          conversationMode: chatSession.conversationMode,
          history: history.map((message) => ({
            content: message.content,
            role: message.role,
          })),
          modelId: chatSession.modelId,
          projectName: chatSession.projectId ? (await store.getProject(chatSession.projectId))?.name ?? null : null,
          prompt: content,
          providerId: chatSession.providerId,
          workspaceName: workspace.name,
        });
        const usageSummary = await store.getUsageSummary(workspace.id);
        if (!usageSummary) {
          throwApiError(request, 500, "usage_missing", "Usage summary could not be computed.");
        }

        const { forecastCostCents, forecastTokens } = getUsageForecast(usageSummary);
        const entitlement = evaluateEntitlementAccess({
          action: "chat",
          credentialSource: readiness.credentialSource,
          managedCreditForecastCents:
            getUsageForecast(usageSummary).managedCreditForecastCents +
            (readiness.credentialSource === "environment_managed" ? estimate.estimatedCostCents : 0),
          workspace,
        });
        if (!entitlement.allowed) {
          throwEntitlementFailure(request, entitlement);
        }

        const budget = checkBudget({
          dailyBudgetCents: usageSummary.dailyBudgetCents,
          dailyTokenLimit: usageSummary.dailyTokenLimit,
          estimatedCostCents: estimate.estimatedCostCents,
          estimatedTokens: estimate.estimate.estimatedTotalTokens,
          settledCostCents: forecastCostCents,
          settledTokens: forecastTokens,
        });
        if (!budget.allowed) {
          throwApiError(request, 402, "quota_exceeded", "Daily workspace limit would be exceeded.", budget);
        }

        const risk = calculateRiskScore({
          concurrentJobs: await store.countActiveJobs(workspace.id),
          estimatedTokens: estimate.estimate.estimatedTotalTokens,
          isStepUpFresh: Boolean(
            auth.session.stepUpUntil && Date.parse(auth.session.stepUpUntil) > Date.now(),
          ),
          repeatedPromptCount: await store.countRecentMatchingMessages(workspace.id, content),
        });

        if (risk.action === "suspend") {
          await store.suspendWorkspace(workspace.id);
        }
        if (risk.action === "block" || risk.action === "suspend") {
          await createAuditedRiskEvent({
            action: risk.action,
            jobId: null,
            reason: risk.reasons.join(", "),
            score: risk.score,
            severity: risk.severity,
            userId: auth.user.id,
            workspaceId: workspace.id,
            auditContext: {
              correlationId,
              requestId: request.id,
              userId: auth.user.id,
              projectId: chatSession.projectId ?? null,
              chatSessionId: chatSession.id,
              policy: {
                decision: risk.action,
                reason: risk.reasons.join(", "),
              },
            },
          });
          throwApiError(request, 403, "policy_blocked", "Prompt was blocked by risk controls.", risk);
        }

        const message = await store.createMessage(chatSession.id, "user", content, {
          deviceId: auth.session.deviceId,
        });

        const usageEntry = await store.createUsageEntry({
          category: "chat",
          estimateCostCents: estimate.estimatedCostCents,
          estimateTokens: estimate.estimate.estimatedTotalTokens,
          jobId: null,
          metadata: {
            billingBasis: estimate.billingBasis,
            conversationMode: chatSession.conversationMode,
            credentialSource: readiness.credentialSource,
            estimateConfidence: estimate.estimate.confidence,
            estimatedInputTokens: estimate.estimate.estimatedInputTokens,
            estimatedOutputTokens: estimate.estimate.estimatedOutputTokens,
            meterKind: estimate.meterKind,
            pricingVersion: estimate.pricingVersion,
            settlementSource: "pending_provider",
          },
          modelId: chatSession.modelId,
          providerId: chatSession.providerId,
          userId: auth.user.id,
          workspaceId: workspace.id,
        });

        let job;
        try {
          job = await store.createJob({
            chatSessionId: chatSession.id,
            idempotencyKey: getIdempotencyKey(request),
            modelId: chatSession.modelId,
          payload: {
              auditContext: buildAuditContext({
                correlationId,
                requestId: request.id,
                userId: auth.user.id,
                projectId: chatSession.projectId ?? null,
                chatSessionId: chatSession.id,
                usageEntryId: usageEntry.id,
              }),
              conversationMode: chatSession.conversationMode,
              prompt: content,
              usageEntryId: usageEntry.id,
            },
            projectId: chatSession.projectId,
            providerId: chatSession.providerId,
            requestedBy: auth.user.id,
            type: "chat_turn",
            workspaceId: workspace.id,
          });
        } catch (error) {
          await reverseUsageEstimateOnEnqueueFailure(usageEntry.id, error);
          throw error;
        }
        await store.attachUsageEntryToJob(usageEntry.id, job.id);

        // Commit the replay-safe turn result before post-commit audit logging runs.
        // A retry should reuse the same job and message rather than enqueueing again.
        const response = { estimate, job, message, usageSummary };
        await store.completeIdempotency(
          `chat-message:${chatSession.id}`,
          getIdempotencyKey(request),
          createHash("sha256").update(JSON.stringify(body ?? {})).digest("hex"),
          response,
        );

        await appendAuditEvent({
          workspaceId: workspace.id,
          entityId: job.id,
          entityType: "job",
          eventType: "job.queued",
          auditContext: getAuditContextFromPayload(job.payload),
          payload: {
            type: job.type,
          },
        });

        return response;
      },
    );

    return {
      ...response,
      job: toApiJob(response.job),
    };
  });

  app.get("/v1/terminal/sessions", async (request) => {
    await authenticate(request);
    const workspaceId = getQueryParam(request, "workspaceId");
    await requireWorkspace(request, workspaceId);
    const includeArchived = getQueryParam(request, "includeArchived", "false") === "true";
    const requestedLimit = Number.parseInt(getQueryParam(request, "limit", "30"), 10);
    const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 100) : 30;

    return {
      terminalSessions: await store.listTerminalSessions(workspaceId, {
        includeArchived,
        limit,
      }),
    };
  });

  app.post("/v1/terminal/sessions", async (request) => {
    await authenticate(request);
    const body = parseBody(request.body, {
      workspaceId: "workspaceId",
    });
    const workspaceId = String(body.workspaceId);
    const projectId =
      typeof (body as Record<string, unknown>).projectId === "string"
        ? String((body as Record<string, unknown>).projectId)
        : null;
    const requestedTitle =
      typeof (body as Record<string, unknown>).title === "string"
        ? String((body as Record<string, unknown>).title).trim()
        : "";

    await requireWorkspace(request, workspaceId);
    const project = projectId ? await store.getProject(projectId) : null;
    if (projectId && (!project || project.workspaceId !== workspaceId)) {
      throwApiError(request, 404, "project_not_found", "Project does not exist.");
    }

    const response = await withIdempotency(
      request,
      `terminal-session:${workspaceId}`,
      body,
      async () => {
        const existingSessions = await store.listTerminalSessions(workspaceId, { includeArchived: true, limit: 100 });
        const title = requestedTitle || (project ? `${project.name} terminal` : `Terminal ${existingSessions.length + 1}`);
        const terminalSession = await store.createTerminalSession({
          projectId,
          title,
          workspaceId,
        });

        const response = { terminalSession };
        await store.completeIdempotency(
          `terminal-session:${workspaceId}`,
          getIdempotencyKey(request),
          createHash("sha256").update(JSON.stringify(body ?? {})).digest("hex"),
          response,
        );

        await appendAuditEvent({
          workspaceId,
          entityId: terminalSession.id,
          entityType: "terminal_session",
          eventType: "terminal.session_created",
          auditContext: {
            correlationId: createCorrelationId(),
            requestId: request.id,
            userId: authContextOrThrow(request).user.id,
            projectId: terminalSession.projectId,
            terminalSessionId: terminalSession.id,
          },
          payload: {
            projectId: terminalSession.projectId,
            status: terminalSession.status,
            title: terminalSession.title,
          },
        });

        return response;
      },
    );

    return response;
  });

  app.get("/v1/terminal/sessions/:id", async (request) => {
    await authenticate(request);
    const terminalSession = await store.getTerminalSession(getRouteParam(request, "id"));
    if (!terminalSession) {
      throwApiError(request, 404, "terminal_session_not_found", "Terminal session does not exist.");
    }
    await requireWorkspace(request, terminalSession.workspaceId);

    return {
      currentJob: toApiJob(terminalSession.currentJobId ? await store.getJob(terminalSession.currentJobId) : null),
      jobs: (await store.listJobsByTerminalSession(terminalSession.id, 40)).map((job) => toApiJob(job)),
      terminalSession,
    };
  });

  app.patch("/v1/terminal/sessions/:id", async (request) => {
    await authenticate(request);
    const terminalSession = await store.getTerminalSession(getRouteParam(request, "id"));
    if (!terminalSession) {
      throwApiError(request, 404, "terminal_session_not_found", "Terminal session does not exist.");
    }
    await requireWorkspace(request, terminalSession.workspaceId);

    const body =
      request.body && typeof request.body === "object" && !Array.isArray(request.body)
        ? (request.body as Record<string, unknown>)
        : {};
    const title = typeof body.title === "string" ? body.title.trim() : undefined;
    const projectId = typeof body.projectId === "string" ? body.projectId : undefined;

    if ((title !== undefined && !title) || (projectId !== undefined && !projectId.trim())) {
      throwApiError(request, 400, "terminal_session_invalid", "Terminal session updates must contain non-empty values.");
    }

    const activeJob = terminalSession.currentJobId ? await store.getJob(terminalSession.currentJobId) : null;
    const hasActiveCommand =
      activeJob && !["succeeded", "failed", "canceled", "timed_out", "blocked_by_policy"].includes(activeJob.status);
    if (projectId !== undefined && hasActiveCommand) {
      throwApiError(
        request,
        409,
        "terminal_session_busy",
        "Retargeting a terminal tab is only supported when it is idle.",
      );
    }

    let nextProjectId = terminalSession.projectId;
    if (projectId !== undefined) {
      const nextProject = await store.getProject(projectId);
      if (!nextProject || nextProject.workspaceId !== terminalSession.workspaceId) {
        throwApiError(request, 404, "project_not_found", "Project does not exist.");
      }
      nextProjectId = nextProject.id;
    }

    const updated = await store.updateTerminalSession(terminalSession.id, {
      projectId: nextProjectId,
      title: title ?? terminalSession.title,
    });
    if (!updated) {
      throwApiError(request, 404, "terminal_session_not_found", "Terminal session does not exist.");
    }

    await appendAuditEvent({
      workspaceId: updated.workspaceId,
      entityId: updated.id,
      entityType: "terminal_session",
      eventType: "terminal.session_updated",
      auditContext: {
        correlationId: createCorrelationId(),
        requestId: request.id,
        userId: authContextOrThrow(request).user.id,
        projectId: updated.projectId,
        terminalSessionId: updated.id,
      },
      payload: {
        projectId: updated.projectId,
        status: updated.status,
        title: updated.title,
      },
    });

    return { terminalSession: updated };
  });

  app.post("/v1/terminal/sessions/:id/archive", async (request) => {
    await authenticate(request);
    const terminalSession = await store.getTerminalSession(getRouteParam(request, "id"));
    if (!terminalSession) {
      throwApiError(request, 404, "terminal_session_not_found", "Terminal session does not exist.");
    }
    await requireWorkspace(request, terminalSession.workspaceId);

    const activeJob = terminalSession.currentJobId ? await store.getJob(terminalSession.currentJobId) : null;
    if (activeJob && !["succeeded", "failed", "canceled", "timed_out", "blocked_by_policy"].includes(activeJob.status)) {
      throwApiError(
        request,
        409,
        "terminal_session_busy",
        "Terminal tabs can only be archived after the active command finishes or is canceled.",
      );
    }

    const archived = await store.updateTerminalSession(terminalSession.id, {
      currentJobId: null,
      status: "archived",
    });
    if (!archived) {
      throwApiError(request, 404, "terminal_session_not_found", "Terminal session does not exist.");
    }

    await appendAuditEvent({
      workspaceId: archived.workspaceId,
      entityId: archived.id,
      entityType: "terminal_session",
      eventType: "terminal.session_updated",
      auditContext: {
        correlationId: createCorrelationId(),
        requestId: request.id,
        userId: authContextOrThrow(request).user.id,
        projectId: archived.projectId,
        terminalSessionId: archived.id,
      },
      payload: {
        status: archived.status,
      },
    });

    return { terminalSession: archived };
  });

  app.post("/v1/terminal/sessions/:id/commands", async (request) => {
    const auth = await authenticate(request);
    const correlationId = createCorrelationId();
    const terminalSession = await store.getTerminalSession(getRouteParam(request, "id"));
    if (!terminalSession) {
      throwApiError(request, 404, "terminal_session_not_found", "Terminal session does not exist.");
    }
    await requireWorkspace(request, terminalSession.workspaceId);
    if (terminalSession.status === "archived") {
      throwApiError(request, 409, "terminal_session_archived", "Archived terminal tabs cannot accept new commands.");
    }

    const body = parseBody(request.body, {
      command: "command",
    });
    const command = String(body.command);
    const requestedProjectId =
      typeof (body as Record<string, unknown>).projectId === "string"
        ? String((body as Record<string, unknown>).projectId)
        : terminalSession.projectId;
    const targetProject = requestedProjectId ? await store.getProject(requestedProjectId) : null;
    if (requestedProjectId && (!targetProject || targetProject.workspaceId !== terminalSession.workspaceId)) {
      throwApiError(request, 404, "project_not_found", "Project does not exist.");
    }

    const classification = classifyCommand(command, getCommandClassificationOptions());
    if (!classification.allowed) {
      const blockedReason = classification.reason ?? "Command blocked.";
      await createAuditedRiskEvent({
        action: "block",
        aggregationKey: buildPolicyBlockedAggregationKey({
          projectId: requestedProjectId ?? null,
          reason: blockedReason,
          terminalSessionId: terminalSession.id,
        }),
        reason: blockedReason,
        score: 90,
        severity: "high",
        userId: auth.user.id,
        workspaceId: terminalSession.workspaceId,
        auditContext: {
          correlationId,
          requestId: request.id,
          userId: auth.user.id,
          projectId: requestedProjectId ?? null,
          terminalSessionId: terminalSession.id,
          policy: {
            decision: "blocked",
            reason: blockedReason,
          },
        },
        payload: {
          kind: "policy_blocked",
        },
      });
      throwApiError(request, 403, "policy_blocked", blockedReason);
    }

    if (classification.requiresApproval) {
      ensureStepUp(request);
    }

    return withIdempotency(
      request,
      `terminal-command:${terminalSession.id}`,
      {
        command,
        projectId: requestedProjectId ?? null,
      },
      async () => {
        const reservedJobId = `job_${randomUUID()}`;
        const acceptedAt = new Date().toISOString();
        const reservedSession = await store.reserveTerminalSessionCommand({
          currentJobId: reservedJobId,
          lastCommandAt: acceptedAt,
          projectId: requestedProjectId ?? null,
          terminalSessionId: terminalSession.id,
        });
        if (!reservedSession) {
          throwApiError(
            request,
            409,
            "terminal_session_busy",
            "This terminal tab already has an active command. Open another tab or wait for it to finish.",
          );
        }

        let jobResponse;
        try {
          jobResponse = await createJobMutation({
            auth,
            body: {
              command,
              projectId: requestedProjectId,
              workspaceId: terminalSession.workspaceId,
            },
            category: "run",
            command,
            correlationId,
            jobId: reservedJobId,
            request,
            terminalSessionId: terminalSession.id,
            type: "sandbox_command",
            workspaceId: terminalSession.workspaceId,
          });
        } catch (error) {
          await store.updateTerminalSessionIfCurrentJobMatches(terminalSession.id, reservedJobId, {
            currentJobId: null,
            status: "idle",
            updatedAt: new Date().toISOString(),
            lastCommandAt: terminalSession.lastCommandAt,
            projectId: terminalSession.projectId,
          });
          throw error;
        }

        const response = {
          ...jobResponse,
          job: toApiJob(jobResponse.job),
          terminalSession: reservedSession,
        };
        await store.completeIdempotency(
          `terminal-command:${terminalSession.id}`,
          getIdempotencyKey(request),
          createHash(
            "sha256",
          ).update(
            JSON.stringify({
              command,
              projectId: requestedProjectId ?? null,
            }),
          ).digest("hex"),
          response,
        );

        await appendAuditEvent({
          workspaceId: terminalSession.workspaceId,
          entityId: terminalSession.id,
          entityType: "terminal_session",
          eventType: "terminal.command_accepted",
          auditContext: {
            ...getAuditContextFromPayload(jobResponse.job.payload),
            terminalSessionId: terminalSession.id,
          },
          payload: {
            command,
            jobId: reservedJobId,
            projectId: requestedProjectId ?? null,
            status: reservedSession.status,
          },
        });

        return response;
      },
    );
  });

  app.get("/v1/terminal/sessions/:id/events", async (request) => {
    await authenticate(request);
    const terminalSession = await store.getTerminalSession(getRouteParam(request, "id"));
    if (!terminalSession) {
      throwApiError(request, 404, "terminal_session_not_found", "Terminal session does not exist.");
    }
    await requireWorkspace(request, terminalSession.workspaceId);
    const cursor = Number(getQueryParam(request, "cursor", "-1"));

    return {
      currentJob: toApiJob(terminalSession.currentJobId ? await store.getJob(terminalSession.currentJobId) : null),
      events: (await store.listEvents("terminal_session", terminalSession.id, Number.isNaN(cursor) ? -1 : cursor)).map((event) =>
        toApiEvent(event),
      ),
      jobs: (await store.listJobsByTerminalSession(terminalSession.id, 40)).map((job) => toApiJob(job)),
      terminalSession,
    };
  });

  app.post("/v1/runs", async (request) => {
    const auth = await authenticate(request);
    const correlationId = createCorrelationId();
    const body = parseBody(request.body, {
      command: "command",
      projectId: "projectId",
      workspaceId: "workspaceId",
    });
    const workspaceId = String(body.workspaceId);
    await requireWorkspace(request, workspaceId);

    const command = String(body.command);
    const classification = classifyCommand(command, getCommandClassificationOptions());
    if (!classification.allowed) {
      const blockedReason = classification.reason ?? "Command blocked.";
      await createAuditedRiskEvent({
        action: "block",
        aggregationKey: buildPolicyBlockedAggregationKey({
          projectId: typeof body.projectId === "string" ? String(body.projectId) : null,
          reason: blockedReason,
        }),
        reason: blockedReason,
        score: 90,
        severity: "high",
        userId: auth.user.id,
        workspaceId,
        auditContext: {
          correlationId,
          requestId: request.id,
          userId: auth.user.id,
          projectId: typeof body.projectId === "string" ? String(body.projectId) : null,
          policy: {
            decision: "blocked",
            reason: blockedReason,
          },
        },
        payload: {
          kind: "policy_blocked",
        },
      });
      throwApiError(request, 403, "policy_blocked", blockedReason);
    }

    if (classification.requiresApproval) {
      ensureStepUp(request);
    }

    const response = await createJobMutation({
      auth,
      body,
      category: "run",
      command,
      correlationId,
      request,
      type: "sandbox_command",
      workspaceId,
    });
    return {
      ...response,
      job: toApiJob(response.job),
    };
  });

  app.post("/v1/builds", async (request) => {
    const auth = await authenticate(request);
    const body = parseBody(request.body, {
      projectId: "projectId",
      workspaceId: "workspaceId",
    });
    await requireWorkspace(request, String(body.workspaceId));
    const response = await createJobMutation({
      auth,
      body,
      category: "build",
      request,
      type: "build",
      workspaceId: String(body.workspaceId),
    });
    return {
      ...response,
      job: toApiJob(response.job),
    };
  });

  app.post("/v1/deploys", async (request) => {
    const auth = await authenticate(request);
    ensureStepUp(request);
    const body = parseBody(request.body, {
      projectId: "projectId",
      workspaceId: "workspaceId",
    });
    await requireWorkspace(request, String(body.workspaceId));
    const response = await createJobMutation({
      auth,
      body,
      category: "deploy",
      request,
      type: "deploy",
      workspaceId: String(body.workspaceId),
    });
    return {
      ...response,
      job: toApiJob(response.job),
    };
  });

  app.get("/v1/jobs/:id", async (request) => {
    await authenticate(request);
    const job = await store.getJob(getRouteParam(request, "id"));
    if (!job) {
      throwApiError(request, 404, "job_not_found", "Job does not exist.");
    }
    await requireWorkspace(request, job.workspaceId);
    return { job: toApiJob(job) };
  });

  app.get("/v1/jobs/:id/events", async (request) => {
    await authenticate(request);
    const job = await store.getJob(getRouteParam(request, "id"));
    if (!job) {
      throwApiError(request, 404, "job_not_found", "Job does not exist.");
    }
    await requireWorkspace(request, job.workspaceId);
    const cursor = Number(getQueryParam(request, "cursor", "-1"));
    return {
      events: (await store.listEvents("job", job.id, Number.isNaN(cursor) ? -1 : cursor)).map((event) => toApiEvent(event)),
      job: toApiJob(job),
    };
  });

  app.post("/v1/jobs/:id/cancel", async (request) => {
    await authenticate(request);
    const job = await store.getJob(getRouteParam(request, "id"));
    if (!job) {
      throwApiError(request, 404, "job_not_found", "Job does not exist.");
    }
    await requireWorkspace(request, job.workspaceId);
    if (["succeeded", "failed", "canceled", "timed_out", "blocked_by_policy"].includes(job.status)) {
      return { job: toApiJob(job) };
    }

    if ((job.status === "running" || job.status === "canceling" || job.status === "awaiting_input") && job.type !== "sandbox_command") {
      throwApiError(request, 409, "cancel_unsupported", "This running job type cannot be canceled safely yet.");
    }

    if (job.status === "queued") {
      const updated = await store.updateJob(job.id, {
        errorCode: "job_canceled",
        errorMessage: "Run canceled by user.",
        finishedAt: new Date().toISOString(),
        status: "canceled",
      });
      const releasedSession = job.terminalSessionId
        ? await store.updateTerminalSessionIfCurrentJobMatches(job.terminalSessionId, job.id, {
            currentJobId: null,
            status: "idle",
            updatedAt: updated?.finishedAt ?? updated?.updatedAt,
          })
        : null;
      const auditContext = getAuditContextFromPayload(job.payload);
      if (job.terminalSessionId) {
        await appendAuditEvent({
          workspaceId: job.workspaceId,
          entityId: job.terminalSessionId,
          entityType: "terminal_session",
          eventType: "terminal.cancel_requested",
          auditContext: {
            ...auditContext,
            terminalSessionId: job.terminalSessionId,
          },
          payload: {
            jobId: job.id,
            status: "canceled",
          },
        });
        await appendAuditEvent({
          workspaceId: job.workspaceId,
          entityId: job.terminalSessionId,
          entityType: "terminal_session",
          eventType: "terminal.command_finished",
          auditContext: {
            ...auditContext,
            terminalSessionId: job.terminalSessionId,
          },
          payload: {
            jobId: job.id,
            status: "canceled",
          },
        });
        if (releasedSession) {
          await appendAuditEvent({
            workspaceId: job.workspaceId,
            entityId: job.terminalSessionId,
            entityType: "terminal_session",
            eventType: "terminal.session_updated",
            auditContext: {
              ...auditContext,
              terminalSessionId: job.terminalSessionId,
            },
            payload: {
              currentJobId: releasedSession.currentJobId,
              status: releasedSession.status,
            },
          });
        }
      }
      await appendAuditEvent({
        workspaceId: job.workspaceId,
        entityId: job.id,
        entityType: "job",
        eventType: "job.updated",
        auditContext,
        payload: { status: "canceled" },
      });
      await appendAuditEvent({
        workspaceId: job.workspaceId,
        entityId: job.id,
        entityType: "job",
        eventType: "job.canceled",
        auditContext,
        payload: { status: "canceled" },
      });
      return { job: toApiJob(updated) };
    }

    const existingCancelRequestedAt = getJobCancelRequestedAt(job.payload);
    if (existingCancelRequestedAt) {
      if (job.status === "running" || job.status === "awaiting_input") {
        const remoteExecution = getRemoteExecutionPayload(job.payload);
        const updated = await store.updateJob(job.id, {
          status: "canceling",
          payload: {
            cancelRequestedAt: existingCancelRequestedAt,
            ...(remoteExecution
              ? {
                  remoteExecution: {
                    ...remoteExecution,
                    cancelRequestedAt: existingCancelRequestedAt,
                  },
                }
              : {}),
          },
        });
        return { job: toApiJob(updated) };
      }

      return { job: toApiJob(job) };
    }

    const cancelRequestedAt = new Date().toISOString();
    const remoteExecution = getRemoteExecutionPayload(job.payload);
    const updated = await store.updateJob(job.id, {
      status: "canceling",
      payload: {
        cancelRequestedAt,
        ...(remoteExecution
          ? {
              remoteExecution: {
                ...remoteExecution,
                cancelRequestedAt,
              },
            }
          : {}),
      },
    });
    const auditContext = getAuditContextFromPayload(job.payload);
    await appendAuditEvent({
      workspaceId: job.workspaceId,
      entityId: job.id,
      entityType: "job",
      eventType: "job.cancel_requested",
      auditContext,
      payload: {
        cancelRequested: true,
        cancelRequestedAt,
        status: updated?.status ?? "canceling",
      },
    });
    if (job.terminalSessionId) {
      await appendAuditEvent({
        workspaceId: job.workspaceId,
        entityId: job.terminalSessionId,
        entityType: "terminal_session",
        eventType: "terminal.cancel_requested",
        auditContext: {
          ...auditContext,
          terminalSessionId: job.terminalSessionId,
        },
        payload: {
          cancelRequestedAt,
          jobId: job.id,
          status: updated?.status ?? "canceling",
        },
      });
    }
    return { job: toApiJob(updated) };
  });

  app.post("/v1/jobs/:id/input", async (request) => {
    const auth = await authenticate(request);
    const body = parseBody(request.body, {
      input: "input",
    });
    const job = await store.getJob(getRouteParam(request, "id"));
    if (!job) {
      throwApiError(request, 404, "job_not_found", "Job does not exist.");
    }
    await requireWorkspace(request, job.workspaceId);

    if (job.type !== "sandbox_command") {
      throwApiError(request, 409, "input_unsupported", "Only terminal command jobs can receive post-spawn input.");
    }

    if (!["running", "awaiting_input"].includes(job.status)) {
      throwApiError(request, 409, "input_unavailable", "This job is not currently accepting post-spawn input.");
    }

    const inputText = String(body.input);
    if (!inputText.trim().length) {
      throwApiError(request, 400, "input_invalid", "Input cannot be empty.");
    }

    if (inputText.length > 4_000) {
      throwApiError(request, 400, "input_invalid", "Input is too large for the current mobile terminal flow.");
    }

    const remoteExecution = getRemoteExecutionPayload(job.payload);
    if (!remoteExecution || remoteExecution.adapterKind !== "managed_vendor") {
      throwApiError(
        request,
        409,
        "input_unsupported",
        "This job is not attached to a terminal backend that supports post-spawn input.",
      );
    }

    if (remoteExecution.executorKind !== "local_process") {
      throwApiError(
        request,
        409,
        "input_unsupported",
        "The active executor does not support post-spawn input. Managed isolated sandboxes remain non-PTY today.",
      );
    }

    if (!config.executionConfig.managedVendor) {
      throwApiError(
        request,
        503,
        "adapter_unavailable",
        "The managed terminal backend is unavailable for post-spawn input.",
      );
    }

    const response = await withIdempotency(
      request,
      `job-input:${job.id}`,
      body,
      async () => {
        const inputId = getIdempotencyKey(request);
        const appendNewline = body.appendNewline !== false;
        const remoteResponse = await sendManagedVendorExecutionInput(
          config.executionConfig.managedVendor!,
          remoteExecution.executionId,
          {
            appendNewline,
            input: inputText,
            inputId,
          },
        );

        if (job.terminalSessionId) {
          await appendAuditEvent({
            workspaceId: job.workspaceId,
            entityId: job.terminalSessionId,
            entityType: "terminal_session",
            eventType: "terminal.input_sent",
            auditContext: {
              ...getAuditContextFromPayload(job.payload),
              terminalSessionId: job.terminalSessionId,
            },
            payload: {
              appendedNewline: appendNewline,
              inputBytes: Buffer.byteLength(inputText, "utf8"),
              inputId,
              jobId: job.id,
            },
          });
        }

        return {
          accepted: remoteResponse.accepted,
          inputId,
          job: toApiJob(await store.getJob(job.id)),
        };
      },
    );

    if (!response.accepted) {
      throwApiError(request, 409, "input_unavailable", "The terminal backend rejected this input payload.");
    }

    return {
      accepted: true,
      job: response.job,
      terminalInput: {
        mode: "line",
        pty: false,
      },
    };
  });

  app.get("/v1/usage/live", async (request) => {
    await authenticate(request);
    const workspaceId = getQueryParam(request, "workspaceId");
    await requireWorkspace(request, workspaceId);
    const [entries, summary, workspace] = await Promise.all([
      store.listUsageEntries(workspaceId, 50),
      store.getUsageSummary(workspaceId),
      store.getWorkspaceById(workspaceId),
    ]);
    if (!workspace) {
      throwApiError(request, 404, "workspace_not_found", "Workspace does not exist.");
    }
    return {
      ...buildUsageView(entries, summary),
      billing: resolveBillingSummary({
        managedCreditForecastCents: getUsageForecast(summary).managedCreditForecastCents,
        workspace,
      }),
    };
  });

  app.get("/v1/notifications", async (request) => {
    const auth = await authenticate(request);
    const workspaceId = getQueryParam(request, "workspaceId", null);
    if (workspaceId) {
      await requireWorkspace(request, workspaceId);
    }
    return {
      notifications: await store.listNotifications(auth.user.id, workspaceId),
    };
  });

  app.get("/v1/notification-deliveries", async (request) => {
    const auth = await authenticate(request);
    const workspaceId = getQueryParam(request, "workspaceId", null);
    if (!workspaceId) {
      throwApiError(request, 400, "workspace_required", "Workspace is required.");
    }
    await requireWorkspace(request, workspaceId);
    const requestedLimit = Number.parseInt(getQueryParam(request, "limit", "20"), 10);
    const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 50) : 20;

    const [workspaceDeliveries, currentDeviceDeliveries] = await Promise.all([
      store.listNotificationDeliveriesByWorkspace(workspaceId, limit),
      store.listNotificationDeliveriesByDevice(auth.user.id, auth.session.deviceId, limit, workspaceId),
    ]);

    return {
      currentDeviceDeliveries,
      workspaceDeliveries,
    };
  });

  app.post("/v1/notifications/:id/read", async (request) => {
    const auth = await authenticate(request);
    await store.markNotificationRead(getRouteParam(request, "id"), auth.user.id);
    return { ok: true };
  });

  app.get("/v1/devices/notifications", async (request) => {
    const auth = await authenticate(request);
    return {
      devices: await store.listNotificationDevices(auth.user.id),
    };
  });

  app.post("/v1/devices/notifications", async (request) => {
    const auth = await authenticate(request);
    const body = parseBody(request.body, {
      platform: "platform",
      pushToken: "pushToken",
    });
    const workspaceId =
      typeof (body as Record<string, unknown>).workspaceId === "string"
        ? String((body as Record<string, unknown>).workspaceId)
        : null;

    if (workspaceId) {
      await requireWorkspace(request, workspaceId);
    }

    const pushToken = String(body.pushToken);
    const platform = String(body.platform);
    if (!["ios", "android", "web"].includes(platform)) {
      throwApiError(request, 400, "device_platform_invalid", "Platform must be ios, android, or web.");
    }

    const device = await store.upsertNotificationDevice({
      appVersion:
        typeof (body as Record<string, unknown>).appVersion === "string"
          ? String((body as Record<string, unknown>).appVersion)
          : null,
      deviceId: auth.session.deviceId,
      locale:
        typeof (body as Record<string, unknown>).locale === "string"
          ? String((body as Record<string, unknown>).locale)
          : null,
      platform: platform as "ios" | "android" | "web",
      pushTokenCiphertext: encryptSecret(pushToken, config.jwtSecret),
      pushTokenHint: `${pushToken.slice(0, 6)}...${pushToken.slice(-4)}`,
      userId: auth.user.id,
      workspaceId,
    });

    return { device };
  });

  app.delete("/v1/devices/notifications/current", async (request) => {
    const auth = await authenticate(request);
    await store.revokeNotificationDevice(auth.user.id, auth.session.deviceId);
    return { ok: true };
  });

  app.get("/v1/provider-keys", async (request) => {
    const workspaceId = getQueryParam(request, "workspaceId");
    await requireWorkspaceAdmin(request, workspaceId);
    return {
      providerKeys: await store.listProviderKeys(workspaceId),
    };
  });

  app.post("/v1/provider-keys", async (request) => {
    const auth = await authenticate(request);
    ensureStepUp(request);
    const body = parseBody(request.body, {
      label: "label",
      providerId: "providerId",
      secret: "secret",
      workspaceId: "workspaceId",
    });
    await requireWorkspaceAdmin(request, String(body.workspaceId));

    const secret = String(body.secret);
    const saved = await store.saveProviderKey({
      label: String(body.label),
      providerId: String(body.providerId) as "mock" | "openai" | "anthropic" | "gemini",
      secretCiphertext: encryptSecret(secret, config.jwtSecret),
      secretHint: `${secret.slice(0, 4)}...${secret.slice(-4)}`,
      userId: auth.user.id,
      workspaceId: String(body.workspaceId),
    });

    return {
      providerKey: saved
        ? {
            ...saved,
            decryptedPreview: redactSensitiveText(decryptSecret(saved.secretCiphertext, config.jwtSecret)),
          }
        : null,
    };
  });

  app.delete("/v1/provider-keys/:id", async (request) => {
    const auth = await authenticate(request);
    ensureStepUp(request);
    const providerKey = await store.getProviderKeyById(getRouteParam(request, "id"));
    if (!providerKey) {
      throwApiError(request, 404, "provider_key_not_found", "Provider key does not exist.");
    }

    await requireWorkspaceAdmin(request, providerKey.workspaceId);
    const removed = await store.deleteProviderKey(providerKey.id);
    if (!removed) {
      throwApiError(request, 404, "provider_key_not_found", "Provider key does not exist.");
    }

    await store.createNotification({
      workspaceId: removed.workspaceId,
      userId: auth.user.id,
      title: "Provider key revoked",
      body: `${removed.providerId} workspace key '${removed.label}' was revoked by ${auth.user.name}.`,
      kind: "security",
      entityType: "workspace",
      entityId: removed.workspaceId,
      payload: {
        path: "/(tabs)/more",
        providerId: removed.providerId,
        providerKeyId: removed.id,
        screen: "more",
        workspaceId: removed.workspaceId,
      },
    });

    return {
      providerKey: {
        id: removed.id,
        label: removed.label,
        providerId: removed.providerId,
        workspaceId: removed.workspaceId,
      },
    };
  });

  app.get("/v1/admin/risk-events", async (request) => {
    const auth = await authenticate(request);
    const workspaceId = getQueryParam(request, "workspaceId", null);
    const limitParam = getQueryParam(request, "limit", null);
    const statusParam = getQueryParam(request, "status", null) || null;
    const limit = limitParam ? Number(limitParam) : null;
    const status =
      statusParam && ["all", "active", "open", "acknowledged", "resolved"].includes(statusParam)
        ? (statusParam as "acknowledged" | "active" | "all" | "open" | "resolved")
        : null;
    if (limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 200)) {
      throwApiError(request, 400, "risk_limit_invalid", "Risk-event limit must be an integer between 1 and 200.");
    }
    if (statusParam !== null && !status) {
      throwApiError(
        request,
        400,
        "risk_status_invalid",
        "Risk-event status must be one of all, active, open, acknowledged, or resolved.",
      );
    }
    if (workspaceId) {
      await requireWorkspaceAdmin(request, workspaceId);
    } else if (auth.user.role !== "operator") {
      throwApiError(request, 403, "admin_forbidden", "Operator access is required.");
    }
    return {
      riskEvents: await store.listRiskEvents(workspaceId, {
        limit: limit ?? (workspaceId ? 25 : 100),
        status: status ?? "all",
      }),
    };
  });

  app.post("/v1/admin/risk-events/:id/acknowledge", async (request) => {
    const riskEvent = await store.getRiskEventById(getRouteParam(request, "id"));
    if (!riskEvent) {
      throwApiError(request, 404, "risk_event_not_found", "Risk event does not exist.");
    }

    const { auth } = await requireWorkspaceAdmin(request, riskEvent.workspaceId);
    ensureStepUp(request);
    const resolutionNote = parseRiskResolutionNote(request);

    const updated =
      (riskEvent.status === "acknowledged" || riskEvent.status === "resolved") && !resolutionNote
        ? riskEvent
        : riskEvent.status === "resolved"
          ? await store.resolveRiskEvent({
              id: riskEvent.id,
              resolvedByUserId: auth.user.id,
              resolutionNote: resolutionNote || null,
            })
          : await store.acknowledgeRiskEvent({
              acknowledgedByUserId: auth.user.id,
              id: riskEvent.id,
              resolutionNote: resolutionNote || null,
            });

    if (!updated) {
      throwApiError(request, 404, "risk_event_not_found", "Risk event does not exist.");
    }

    await store.createNotification({
      workspaceId: riskEvent.workspaceId,
      userId: auth.user.id,
      title: "Risk event acknowledged",
      body: `Risk event '${riskEvent.reason}' was acknowledged by ${auth.user.name}.`,
      kind: "security",
      entityType: "workspace",
      entityId: riskEvent.workspaceId,
      payload: {
        acknowledgedAt: updated.acknowledgedAt,
        path: "/(tabs)/more",
        riskEventId: updated.id,
        screen: "more",
        status: updated.status,
        workspaceId: riskEvent.workspaceId,
      },
    });

    return {
      riskEvent: updated,
    };
  });

  app.post("/v1/admin/risk-events/:id/resolve", async (request) => {
    const riskEvent = await store.getRiskEventById(getRouteParam(request, "id"));
    if (!riskEvent) {
      throwApiError(request, 404, "risk_event_not_found", "Risk event does not exist.");
    }

    const { auth } = await requireWorkspaceAdmin(request, riskEvent.workspaceId);
    ensureStepUp(request);
    const resolutionNote = parseRiskResolutionNote(request);

    const updated =
      riskEvent.status === "resolved" && !resolutionNote
        ? riskEvent
        : await store.resolveRiskEvent({
            id: riskEvent.id,
            resolvedByUserId: auth.user.id,
            resolutionNote: resolutionNote || null,
          });

    if (!updated) {
      throwApiError(request, 404, "risk_event_not_found", "Risk event does not exist.");
    }

    await store.createNotification({
      workspaceId: riskEvent.workspaceId,
      userId: auth.user.id,
      title: "Risk event resolved",
      body: `Risk event '${riskEvent.reason}' was resolved by ${auth.user.name}.`,
      kind: "security",
      entityType: "workspace",
      entityId: riskEvent.workspaceId,
      payload: {
        path: "/(tabs)/more",
        resolvedAt: updated.resolvedAt,
        riskEventId: updated.id,
        screen: "more",
        status: updated.status,
        workspaceId: riskEvent.workspaceId,
      },
    });

    return {
      riskEvent: updated,
    };
  });

  app.get("/v1/admin/workspaces/:id", async (request) => {
    const workspaceId = getRouteParam(request, "id");
    await requireWorkspaceAdmin(request, workspaceId);
    const [workspace, usageSummary, jobs, riskEvents, recentBillingEvents] = await Promise.all([
      store.getWorkspaceById(workspaceId),
      store.getUsageSummary(workspaceId),
      store.listJobs(workspaceId),
      store.listRiskEvents(workspaceId),
      store.listWorkspaceBillingEvents(workspaceId, 10),
    ]);

    if (!workspace) {
      throwApiError(request, 404, "workspace_not_found", "Workspace does not exist.");
    }

    return {
      activeJobCount: jobs.filter((job) => ["queued", "running", "canceling", "awaiting_input"].includes(job.status)).length,
      billing: resolveBillingSummary({
        managedCreditForecastCents: getUsageForecast(usageSummary).managedCreditForecastCents,
        workspace,
      }),
      recentJobs: jobs.slice(0, 10).map((job) => toApiJob(job)),
      recentBillingEvents,
      recentRiskEvents: riskEvents.slice(0, 10),
      usageSummary,
      workspace,
    };
  });

  app.patch("/v1/admin/workspaces/:id", async (request) => {
    const workspaceId = getRouteParam(request, "id");
    const { auth } = await requireWorkspaceAdmin(request, workspaceId);
    ensureStepUp(request);
    const correlationId = createCorrelationId();
    const body =
      request.body && typeof request.body === "object" && !Array.isArray(request.body)
        ? (request.body as Record<string, unknown>)
        : {};

    const budgetCandidate =
      typeof body.dailyBudgetCents === "number" || typeof body.dailyBudgetCents === "string"
        ? Number(body.dailyBudgetCents)
        : null;
    const tokenCandidate =
      typeof body.dailyTokenLimit === "number" || typeof body.dailyTokenLimit === "string"
        ? Number(body.dailyTokenLimit)
        : null;
    const statusCandidate =
      typeof body.status === "string" && (body.status === "active" || body.status === "suspended")
        ? body.status
        : null;
    const billingStatusCandidate =
      typeof body.billingStatus === "string" &&
      (body.billingStatus === "beta" ||
        body.billingStatus === "active" ||
        body.billingStatus === "past_due" ||
        body.billingStatus === "restricted")
        ? body.billingStatus
        : null;
    const planCandidate =
      typeof body.planId === "string" && body.planId in PLAN_CATALOG
        ? (body.planId as keyof typeof PLAN_CATALOG)
        : null;
    const creditBalanceCandidate =
      typeof body.managedCreditBalanceCents === "number" || typeof body.managedCreditBalanceCents === "string"
        ? Number(body.managedCreditBalanceCents)
        : null;
    const creditDeltaCandidate =
      typeof body.managedCreditDeltaCents === "number" || typeof body.managedCreditDeltaCents === "string"
        ? Number(body.managedCreditDeltaCents)
        : null;
    const lowCreditWarningCandidate =
      typeof body.lowCreditWarningCents === "number" || typeof body.lowCreditWarningCents === "string"
        ? Number(body.lowCreditWarningCents)
        : null;
    const currentWorkspace = await store.getWorkspaceById(workspaceId);

    if (!currentWorkspace) {
      throwApiError(request, 404, "workspace_not_found", "Workspace does not exist.");
    }

    if (
      budgetCandidate !== null &&
      (!Number.isFinite(budgetCandidate) || budgetCandidate < 100 || !Number.isInteger(budgetCandidate))
    ) {
      throwApiError(request, 400, "workspace_budget_invalid", "Daily budget must be an integer >= 100 cents.");
    }

    if (
      tokenCandidate !== null &&
      (!Number.isFinite(tokenCandidate) || tokenCandidate < 1_000 || !Number.isInteger(tokenCandidate))
    ) {
      throwApiError(request, 400, "workspace_token_limit_invalid", "Daily token limit must be an integer >= 1000.");
    }

    if (body.billingStatus !== undefined && billingStatusCandidate === null) {
      throwApiError(
        request,
        400,
        "workspace_billing_status_invalid",
        "Billing status must be beta, active, past_due, or restricted.",
      );
    }

    if (body.planId !== undefined && planCandidate === null) {
      throwApiError(
        request,
        400,
        "workspace_plan_invalid",
        "Plan must be one of beta_byok, pilot_managed, team_managed, or enterprise.",
      );
    }

    if (
      creditBalanceCandidate !== null &&
      (!Number.isFinite(creditBalanceCandidate) || creditBalanceCandidate < 0 || !Number.isInteger(creditBalanceCandidate))
    ) {
      throwApiError(request, 400, "workspace_credit_balance_invalid", "Managed credit balance must be a non-negative integer.");
    }

    if (
      creditDeltaCandidate !== null &&
      (!Number.isFinite(creditDeltaCandidate) || !Number.isInteger(creditDeltaCandidate))
    ) {
      throwApiError(request, 400, "workspace_credit_delta_invalid", "Managed credit delta must be an integer.");
    }

    if (
      lowCreditWarningCandidate !== null &&
      (!Number.isFinite(lowCreditWarningCandidate) || lowCreditWarningCandidate < 0 || !Number.isInteger(lowCreditWarningCandidate))
    ) {
      throwApiError(
        request,
        400,
        "workspace_low_credit_warning_invalid",
        "Low-credit warning must be a non-negative integer.",
      );
    }

    const nextManagedCreditBalanceCents =
      creditBalanceCandidate !== null
        ? creditBalanceCandidate
        : creditDeltaCandidate !== null
          ? currentWorkspace.managedCreditBalanceCents + creditDeltaCandidate
          : null;
    const nextPlanId = planCandidate ?? currentWorkspace.planId;
    const nextLowCreditWarningCents = lowCreditWarningCandidate ?? currentWorkspace.lowCreditWarningCents;
    const nextStatus = statusCandidate ?? currentWorkspace.status;
    const nextBillingStatus = billingStatusCandidate ?? currentWorkspace.billingStatus;
    const nextDailyBudgetCents = budgetCandidate ?? currentWorkspace.dailyBudgetCents;
    const nextDailyTokenLimit = tokenCandidate ?? currentWorkspace.dailyTokenLimit;
    const effectiveManagedCreditBalanceCents =
      nextManagedCreditBalanceCents ?? currentWorkspace.managedCreditBalanceCents;
    const nextPlanDefinition = PLAN_CATALOG[nextPlanId];

    if (nextManagedCreditBalanceCents !== null && nextManagedCreditBalanceCents < 0) {
      throwApiError(request, 400, "workspace_credit_balance_invalid", "Managed credit balance cannot go below zero.");
    }

    if (
      nextPlanDefinition.hardManagedCreditCap &&
      nextLowCreditWarningCents > effectiveManagedCreditBalanceCents
    ) {
      throwApiError(
        request,
        400,
        "workspace_low_credit_warning_invalid",
        "Low-credit warning cannot exceed the managed credit balance for a managed-credit plan.",
      );
    }

    let workspace = await store.updateWorkspaceLimits(workspaceId, {
      billingStatus: billingStatusCandidate ?? undefined,
      dailyBudgetCents: budgetCandidate ?? undefined,
      dailyTokenLimit: tokenCandidate ?? undefined,
      lowCreditWarningCents: lowCreditWarningCandidate ?? undefined,
      managedCreditBalanceCents: nextManagedCreditBalanceCents ?? undefined,
      planId: planCandidate ?? undefined,
    });

    if (!workspace) {
      throwApiError(request, 404, "workspace_not_found", "Workspace does not exist.");
    }

    if (planCandidate && planCandidate !== currentWorkspace.planId) {
      await store.createWorkspaceBillingEvent({
        balanceAfterCents: workspace.managedCreditBalanceCents,
        eventType: "plan_changed",
        fromValue: currentWorkspace.planId,
        metadata: {
          requestId: request.id,
        },
        toValue: workspace.planId,
        userId: auth.user.id,
        workspaceId,
      });
    }

    if (billingStatusCandidate && billingStatusCandidate !== currentWorkspace.billingStatus) {
      await store.createWorkspaceBillingEvent({
        balanceAfterCents: workspace.managedCreditBalanceCents,
        eventType: "status_changed",
        fromValue: currentWorkspace.billingStatus,
        metadata: {
          requestId: request.id,
        },
        toValue: workspace.billingStatus,
        userId: auth.user.id,
        workspaceId,
      });
    }

    if (
      nextManagedCreditBalanceCents !== null &&
      nextManagedCreditBalanceCents !== currentWorkspace.managedCreditBalanceCents
    ) {
      await store.createWorkspaceBillingEvent({
        balanceAfterCents: workspace.managedCreditBalanceCents,
        deltaCents: workspace.managedCreditBalanceCents - currentWorkspace.managedCreditBalanceCents,
        eventType: "credit_adjusted",
        metadata: {
          requestId: request.id,
        },
        userId: auth.user.id,
        workspaceId,
      });
    }

    if (statusCandidate && statusCandidate !== workspace.status) {
      if (statusCandidate === "suspended") {
        await store.suspendWorkspace(workspaceId);
        await createAuditedRiskEvent({
          action: "suspend",
          reason: "Workspace suspended by admin patch.",
          score: 100,
          severity: "critical",
          userId: auth.user.id,
          workspaceId,
          auditContext: {
            correlationId,
            requestId: request.id,
            userId: auth.user.id,
            policy: {
              decision: "suspend",
              reason: "Workspace suspended by admin patch.",
            },
          },
        });
      } else {
        await store.activateWorkspace(workspaceId);
        await createAuditedRiskEvent({
          action: "observe",
          reason: "Workspace reactivated by admin patch.",
          score: 10,
          severity: "low",
          userId: auth.user.id,
          workspaceId,
          auditContext: {
            correlationId,
            requestId: request.id,
            userId: auth.user.id,
            policy: {
              decision: "observe",
              reason: "Workspace reactivated by admin patch.",
            },
          },
        });
      }

      workspace = await store.getWorkspaceById(workspaceId);
    }

    if (!workspace) {
      throwApiError(request, 404, "workspace_not_found", "Workspace does not exist.");
    }

    const changedFields = [
      workspace.planId !== currentWorkspace.planId ? "planId" : null,
      workspace.billingStatus !== currentWorkspace.billingStatus ? "billingStatus" : null,
      workspace.dailyBudgetCents !== currentWorkspace.dailyBudgetCents ? "dailyBudgetCents" : null,
      workspace.dailyTokenLimit !== currentWorkspace.dailyTokenLimit ? "dailyTokenLimit" : null,
      workspace.managedCreditBalanceCents !== currentWorkspace.managedCreditBalanceCents
        ? "managedCreditBalanceCents"
        : null,
      workspace.lowCreditWarningCents !== currentWorkspace.lowCreditWarningCents ? "lowCreditWarningCents" : null,
      workspace.status !== currentWorkspace.status ? "status" : null,
    ].filter((field): field is string => field !== null);

    if (changedFields.length > 0) {
      await appendAuditEvent({
        auditContext: {
          correlationId,
          requestId: request.id,
          userId: auth.user.id,
          policy: {
            decision: "workspace_controls_updated",
            nextBillingStatus,
            nextPlanId,
            nextStatus,
          },
        },
        entityId: workspaceId,
        entityType: "workspace",
        eventType: "workspace.billing_updated",
        payload: {
          billingStatus: nextBillingStatus,
          changedFields,
          dailyBudgetCents: nextDailyBudgetCents,
          dailyTokenLimit: nextDailyTokenLimit,
          lowCreditWarningCents: nextLowCreditWarningCents,
          managedCreditBalanceCents: effectiveManagedCreditBalanceCents,
          planId: nextPlanId,
          status: nextStatus,
        },
        workspaceId,
      });
    }

    await store.createNotification({
      workspaceId,
      userId: auth.user.id,
      title: "Workspace controls updated",
      body: `Budget, token caps, or status changed for '${workspace.name}'.`,
      kind: "security",
      entityType: "workspace",
      entityId: workspaceId,
      payload: {
        billingStatus: workspace.billingStatus,
        dailyBudgetCents: workspace.dailyBudgetCents,
        dailyTokenLimit: workspace.dailyTokenLimit,
        managedCreditBalanceCents: workspace.managedCreditBalanceCents,
        path: "/(tabs)/more",
        planId: workspace.planId,
        screen: "more",
        status: workspace.status,
        workspaceId,
      },
    });

    return {
      billing: resolveBillingSummary({
        managedCreditForecastCents: getUsageForecast(await store.getUsageSummary(workspaceId)).managedCreditForecastCents,
        workspace,
      }),
      workspace,
    };
  });

  app.post("/v1/admin/workspaces/:id/suspend", async (request) => {
    const { auth } = await requireWorkspaceAdmin(request, getRouteParam(request, "id"));
    ensureStepUp(request);
    const workspaceId = getRouteParam(request, "id");
    const correlationId = createCorrelationId();
    await store.suspendWorkspace(workspaceId);
    await createAuditedRiskEvent({
      action: "suspend",
      reason: "Workspace suspended by operator.",
      score: 100,
      severity: "critical",
      userId: auth.user.id,
      workspaceId,
      auditContext: {
        correlationId,
        requestId: request.id,
        userId: auth.user.id,
        policy: {
          decision: "suspend",
          reason: "Workspace suspended by operator.",
        },
      },
    });
    return { ok: true };
  });

  app.post("/v1/artifacts/:id/access", async (request) => {
    const artifact = await store.getArtifact(getRouteParam(request, "id"));
    if (!artifact) {
      throwApiError(request, 404, "artifact_not_found", "Artifact does not exist.");
    }

    const auth = await authenticate(request);
    await requireWorkspace(request, artifact.workspaceId);
    const previewToken = await signArtifactPreviewToken(artifact.id, auth.user, auth.session, artifact.workspaceId);

    return {
      expiresAt: new Date(Date.now() + 2 * 60 * 1000).toISOString(),
      previewToken,
    };
  });

  app.get("/v1/artifacts/:id/content", async (request, reply) => {
    const artifact = await store.getArtifact(getRouteParam(request, "id"));
    if (!artifact) {
      throwApiError(request, 404, "artifact_not_found", "Artifact does not exist.");
    }
    await authenticateArtifactAccess(request, artifact.id, artifact.workspaceId);
    await requireWorkspace(request, artifact.workspaceId);
    const content = await artifactStore.read(artifact.path);
    reply.header("Cache-Control", "no-store");
    reply.type(artifact.contentType);
    return reply.send(content);
  });

  app.get("/v1/realtime", { websocket: true }, async (socket, request) => {
    try {
      await authenticateFromAnyToken(request);
    } catch (error) {
      sendRealtimeError(socket, request, error, "auth_invalid", "Unauthorized");
      socket.close();
      return;
    }

    const subscriptions = new Map<
      string,
      { cursor: number; entityId: string; entityType: "chat_session" | "job" | "notification" | "terminal_session" }
    >();

    let pollInFlight = false;
    const flushSubscriptions = async () => {
      if (pollInFlight) {
        return;
      }
      pollInFlight = true;
      try {
        for (const [key, value] of subscriptions) {
          const events = await store.listEvents(value.entityType, value.entityId, value.cursor);
          for (const event of events) {
            sendRealtimeMessage(socket, { type: "event", event: toApiEvent(event) });
            subscriptions.set(key, {
              ...value,
              cursor: event.seq,
            });
            value.cursor = event.seq;
          }
        }
      } catch (error) {
        sendRealtimeError(socket, request, error, "realtime_poll_failed", "Realtime replay failed.");
      } finally {
        pollInFlight = false;
      }
    };

    const poll = setInterval(() => {
      void flushSubscriptions();
    }, 1000);

    socket.on("message", async (buffer: Buffer) => {
      try {
        const message = JSON.parse(buffer.toString("utf8")) as {
          cursor?: number;
          entityId?: string;
          entityType?: "chat_session" | "job" | "notification" | "terminal_session";
          type?: string;
        };

        if (message.type === "subscribe" && message.entityId && isRealtimeEntityType(message.entityType)) {
          if (
            subscriptions.size >= MAX_REALTIME_SUBSCRIPTIONS &&
            !subscriptions.has(`${message.entityType}:${message.entityId}`)
          ) {
            throwApiError(
              request,
              429,
              "realtime_subscription_limit",
              `Realtime subscriptions are limited to ${String(MAX_REALTIME_SUBSCRIPTIONS)} per socket.`,
            );
          }
          if (message.cursor !== undefined && (!Number.isInteger(message.cursor) || message.cursor < -1)) {
            throwApiError(
              request,
              400,
              "realtime_cursor_invalid",
              "Realtime cursor must be an integer greater than or equal to -1.",
            );
          }
          await authorizeRealtimeSubscription(request, message.entityType, message.entityId);
          const key = `${message.entityType}:${message.entityId}`;
          subscriptions.set(key, {
            cursor: message.cursor ?? -1,
            entityId: message.entityId,
            entityType: message.entityType,
          });
          sendRealtimeMessage(socket, { type: "subscribed", key });
          void flushSubscriptions();
          return;
        }

        if (message.type === "unsubscribe" && message.entityId && isRealtimeEntityType(message.entityType)) {
          subscriptions.delete(`${message.entityType}:${message.entityId}`);
          sendRealtimeMessage(socket, { type: "unsubscribed", key: `${message.entityType}:${message.entityId}` });
          return;
        }
        throwApiError(request, 400, "realtime_message_invalid", "Malformed realtime message.");
      } catch (error) {
        sendRealtimeError(socket, request, error, "realtime_message_invalid", "Malformed realtime message.");
      }
    });

    socket.on("close", () => {
      clearInterval(poll);
    });
  });

  async function createJobMutation(input: {
    auth: AuthContext;
    body: Record<string, unknown>;
    category: "run" | "build" | "deploy";
    command?: string;
    correlationId?: string;
    jobId?: string;
    request: FastifyRequest;
    terminalSessionId?: string | null;
    type: "sandbox_command" | "build" | "deploy";
    workspaceId: string;
  }) {
    return withIdempotency(
      input.request,
      `job:${input.workspaceId}:${input.type}`,
      input.body,
      async () => {
        const correlationId = input.correlationId ?? createCorrelationId();
        const [usageSummary, workspace] = await Promise.all([
          store.getUsageSummary(input.workspaceId),
          store.getWorkspaceById(input.workspaceId),
        ]);
        if (!usageSummary || !workspace) {
          throwApiError(input.request, 500, "usage_missing", "Usage summary could not be computed.");
        }

        const projectId = typeof input.body.projectId === "string" ? String(input.body.projectId) : null;
        const project = projectId ? await store.getProject(projectId) : null;
        const scopedProject = project && project.workspaceId === input.workspaceId ? project : null;

        if (input.type === "build" || input.type === "deploy") {
          if (!scopedProject) {
            throwApiError(input.request, 404, "project_not_found", "Project does not exist.");
          }

          const capability = getProjectArtifactCapability(scopedProject.type);
          const action = input.type === "build" ? "build" : "deploy";
          const actionSupported = input.type === "build" ? capability.buildSupported : capability.deploySupported;
          if (!actionSupported) {
            throwApiError(
              input.request,
              409,
              "project_type_unsupported",
              input.type === "build"
                ? "This project type does not support the current mobile build-artifact flow."
                : "This project type does not support the current mobile deploy-artifact flow.",
              {
                action,
                projectId: scopedProject.id,
                projectType: scopedProject.type,
                supportDetail: capability.detail,
                supportedProjectTypes: PROJECT_ARTIFACT_SUPPORTED_TYPES,
              },
            );
          }
        }

        const projectFiles = scopedProject ? await store.listProjectFiles(scopedProject.id) : [];
        const usageEstimate =
          input.type === "sandbox_command"
            ? estimateTerminalCommandUsage(input.command ?? "")
            : input.type === "build"
              ? estimateBuildUsage(projectFiles)
              : estimateDeployUsage(projectFiles);
        const { forecastCostCents, forecastTokens, managedCreditForecastCents } = getUsageForecast(usageSummary);
        const entitlement = evaluateEntitlementAccess({
          action:
            input.type === "sandbox_command"
              ? "run"
              : input.type === "build"
                ? "build"
                : "deploy",
          managedCreditForecastCents,
          workspace,
        });
        if (!entitlement.allowed) {
          throwEntitlementFailure(input.request, entitlement);
        }

        const budget = checkBudget({
          dailyBudgetCents: usageSummary.dailyBudgetCents,
          dailyTokenLimit: usageSummary.dailyTokenLimit,
          estimatedCostCents: usageEstimate.estimateCostCents,
          estimatedTokens: usageEstimate.estimateTokens,
          settledCostCents: forecastCostCents,
          settledTokens: forecastTokens,
        });
        if (!budget.allowed) {
          throwApiError(input.request, 402, "quota_exceeded", "Daily workspace limit would be exceeded.", budget);
        }

        const risk = calculateRiskScore({
          commandClassification: input.command
            ? classifyCommand(input.command, getCommandClassificationOptions())
            : undefined,
          concurrentJobs: await store.countActiveJobs(input.workspaceId),
          estimatedTokens: usageEstimate.estimateTokens,
          isStepUpFresh: Boolean(
            input.auth.session.stepUpUntil && Date.parse(input.auth.session.stepUpUntil) > Date.now(),
          ),
          repeatedPromptCount: 0,
        });
        if (risk.action === "suspend") {
          await store.suspendWorkspace(input.workspaceId);
        }
        if (risk.action === "block" || risk.action === "suspend") {
          await createAuditedRiskEvent({
            action: risk.action,
            reason: risk.reasons.join(", "),
            score: risk.score,
            severity: risk.severity,
            userId: input.auth.user.id,
            workspaceId: input.workspaceId,
            auditContext: {
              correlationId,
              requestId: input.request.id,
              userId: input.auth.user.id,
              projectId: scopedProject?.id ?? null,
              terminalSessionId: input.terminalSessionId ?? null,
              policy: {
                decision: risk.action,
                reason: risk.reasons.join(", "),
              },
            },
          });
          throwApiError(input.request, 403, "policy_blocked", "Action blocked by risk controls.", risk);
        }

        const usageEntry = await store.createUsageEntry({
          category: input.category,
          estimateCostCents: usageEstimate.estimateCostCents,
          estimateTokens: usageEstimate.estimateTokens,
          jobId: null,
          metadata: {
            billingBasis: usageEstimate.billingBasis,
            estimateConfidence: usageEstimate.estimateConfidence,
            meterKind: usageEstimate.meterKind,
            pricingVersion: usageEstimate.pricingVersion,
            settlementSource: input.type === "sandbox_command" ? "execution_measured" : "internal_fixed",
          },
          userId: input.auth.user.id,
          workspaceId: input.workspaceId,
        });

        const executionPolicy =
          input.type === "sandbox_command" ? createDenyAllExecutionPolicy("mobile_run_default") : null;
        let job;
        try {
          job = await store.createJob({
            command: input.command ?? null,
            id: input.jobId,
            idempotencyKey: getIdempotencyKey(input.request),
            payload: {
              auditContext: buildAuditContext({
                correlationId,
                requestId: input.request.id,
                userId: input.auth.user.id,
                projectId: scopedProject?.id ?? null,
                terminalSessionId: input.terminalSessionId ?? null,
                usageEntryId: usageEntry.id,
                policy:
                  executionPolicy
                    ? {
                        decision: "allowed",
                        reason: executionPolicy.egress.reason,
                      }
                    : {},
              }),
              ...(executionPolicy ? { executionPolicy } : {}),
              usageEntryId: usageEntry.id,
            },
            projectId: scopedProject?.id ?? null,
            requestedBy: input.auth.user.id,
            terminalSessionId: input.terminalSessionId ?? null,
            type: input.type,
            workspaceId: input.workspaceId,
          });
        } catch (error) {
          await reverseUsageEstimateOnEnqueueFailure(usageEntry.id, error);
          throw error;
        }
        await store.attachUsageEntryToJob(usageEntry.id, job.id);

        // Commit the replay-safe response before any non-critical audit logging runs.
        // If logging fails after this point, a retry should still reuse the durable
        // job response instead of creating a duplicate job or usage entry.
        const response = { job, usageSummary };
        await store.completeIdempotency(
          `job:${input.workspaceId}:${input.type}`,
          getIdempotencyKey(input.request),
          createHash("sha256").update(JSON.stringify(input.body ?? {})).digest("hex"),
          response,
        );

        await appendAuditEvent({
          workspaceId: input.workspaceId,
          entityId: job.id,
          entityType: "job",
          eventType: "job.queued",
          auditContext: getAuditContextFromPayload(job.payload),
          payload: {
            type: job.type,
          },
        });

        return response;
      },
    );
  }

  function buildUsageView(
    entries: Awaited<ReturnType<FlaudeStore["listUsageEntries"]>>,
    summary: Awaited<ReturnType<FlaudeStore["getUsageSummary"]>>,
  ) {
    const breakdown = Array.from(
      entries.reduce(
        (acc, entry) => {
          const current = acc.get(entry.category) ?? {
            actualCostCents: 0,
            actualTokens: 0,
            category: entry.category,
            estimateCostCents: 0,
            estimateTokens: 0,
            pendingCount: 0,
            settledCount: 0,
          };
          current.estimateCostCents += entry.estimateCostCents;
          current.actualCostCents += entry.actualCostCents;
          current.estimateTokens += entry.estimateTokens;
          current.actualTokens += entry.actualTokens;
          if (entry.status === "estimated") {
            current.pendingCount += 1;
          }
          if (entry.status === "settled") {
            current.settledCount += 1;
          }
          acc.set(entry.category, current);
          return acc;
        },
        new Map<
          string,
          {
            actualCostCents: number;
            actualTokens: number;
            category: string;
            estimateCostCents: number;
            estimateTokens: number;
            pendingCount: number;
            settledCount: number;
          }
        >(),
      ).values(),
    );

    const pendingEntriesList = entries.filter((entry) => entry.status === "estimated");
    const settledEntries = entries.filter((entry) => entry.status === "settled");
    const { forecastCostCents, forecastTokens } = getUsageForecast(summary);
    const budgetRemainingCents = summary ? Math.max(summary.dailyBudgetCents - forecastCostCents, 0) : 0;
    const tokensRemaining = summary ? Math.max(summary.dailyTokenLimit - forecastTokens, 0) : 0;
    const budgetRatio = summary && summary.dailyBudgetCents > 0 ? forecastCostCents / summary.dailyBudgetCents : 0;
    const tokenRatio = summary && summary.dailyTokenLimit > 0 ? forecastTokens / summary.dailyTokenLimit : 0;
    const pendingEntries =
      typeof summary?.pendingEntryCount === "number" ? summary.pendingEntryCount : pendingEntriesList.length;
    const settledEntriesCount =
      typeof summary?.settledEntryCount === "number" ? summary.settledEntryCount : settledEntries.length;
    const pendingEstimatedCostCents =
      typeof summary?.pendingEstimatedCostCents === "number"
        ? summary.pendingEstimatedCostCents
        : pendingEntriesList.reduce((sum, entry) => sum + entry.estimateCostCents, 0);
    const pendingEstimatedTokens =
      typeof summary?.pendingEstimatedTokens === "number"
        ? summary.pendingEstimatedTokens
        : pendingEntriesList.reduce((sum, entry) => sum + entry.estimateTokens, 0);
    const settledEstimateCostCents =
      typeof summary?.settledEstimateCostCents === "number"
        ? summary.settledEstimateCostCents
        : settledEntries.reduce((sum, entry) => sum + entry.estimateCostCents, 0);
    const settledEstimateTokens =
      typeof summary?.settledEstimateTokens === "number"
        ? summary.settledEstimateTokens
        : settledEntries.reduce((sum, entry) => sum + entry.estimateTokens, 0);

    return {
      breakdown,
      entries,
      reconciliation: {
        costDriftCents: Math.abs(settledEstimateCostCents - (summary?.settledCostCents ?? 0)),
        pendingEntries: pendingEntries,
        pendingEstimatedCostCents,
        pendingEstimatedTokens,
        settledEntries: settledEntriesCount,
        tokenDrift: Math.abs(settledEstimateTokens - (summary?.settledTokens ?? 0)),
      },
      summary,
      thresholds: {
        budgetRemainingCents,
        budgetState: budgetRatio >= 1 ? "blocked" : budgetRatio >= 0.8 ? "warning" : "healthy",
        tokenState: tokenRatio >= 1 ? "blocked" : tokenRatio >= 0.8 ? "warning" : "healthy",
        tokensRemaining,
      },
    };
  }

  return app;
}

function parseBody(body: unknown, required: Record<string, string>) {
  if (!body || typeof body !== "object") {
    throw new Error("Request body must be an object.");
  }

  for (const [field, label] of Object.entries(required)) {
    if (!(field in body)) {
      throw new Error(`Missing required field '${label}'.`);
    }
  }

  return body as Record<string, unknown>;
}

function getRouteParam(request: FastifyRequest, key: string) {
  const params = request.params as Record<string, string>;
  return params[key];
}

function getQueryParam(request: FastifyRequest, key: string, fallback?: string | null) {
  const query = request.query as Record<string, string | undefined>;
  return query[key] ?? fallback ?? "";
}

function getIdempotencyKey(request: FastifyRequest) {
  const header = request.headers["idempotency-key"];
  return typeof header === "string" ? header : `generated_${request.id}`;
}

function getJobCancelRequestedAt(payload: Record<string, unknown>) {
  if (typeof payload.cancelRequestedAt === "string") {
    return payload.cancelRequestedAt;
  }

  const remoteExecution = getRemoteExecutionPayload(payload);
  return typeof remoteExecution?.cancelRequestedAt === "string" ? remoteExecution.cancelRequestedAt : null;
}

function getRemoteExecutionPayload(payload: Record<string, unknown>) {
  const parsed = remoteExecutionJournalSchema.safeParse(payload.remoteExecution);
  return parsed.success ? parsed.data : null;
}
