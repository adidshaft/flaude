import { z } from "zod";

export const providerIdSchema = z.enum(["mock", "openai", "anthropic", "gemini"]);
export type ProviderId = z.infer<typeof providerIdSchema>;

export const conversationModeSchema = z.enum(["planning", "fast"]);
export type ConversationMode = z.infer<typeof conversationModeSchema>;

export const runtimeModeSchema = z.enum(["mock", "live"]);
export type RuntimeMode = z.infer<typeof runtimeModeSchema>;

export const providerCredentialSourceSchema = z.enum([
  "environment_managed",
  "workspace_byok",
  "mock",
  "unavailable",
]);
export type ProviderCredentialSource = z.infer<typeof providerCredentialSourceSchema>;

export const providerRequestPathSchema = z.enum(["disabled", "mock", "live"]);
export type ProviderRequestPath = z.infer<typeof providerRequestPathSchema>;

export const providerReadinessReasonSchema = z.enum([
  "mock_provider",
  "forced_mock_mode",
  "workspace_key_configured_but_mock_mode",
  "environment_key_configured_but_mock_mode",
  "rollout_disabled",
  "plan_requires_byok",
  "workspace_byok_ready",
  "environment_ready",
  "missing_credentials",
]);
export type ProviderReadinessReason = z.infer<typeof providerReadinessReasonSchema>;

export const roleSchema = z.enum(["owner", "member", "operator"]);
export type Role = z.infer<typeof roleSchema>;

export const workspaceStatusSchema = z.enum(["active", "suspended"]);
export type WorkspaceStatus = z.infer<typeof workspaceStatusSchema>;

export const workspacePlanIdSchema = z.enum([
  "beta_byok",
  "pilot_managed",
  "team_managed",
  "enterprise",
]);
export type WorkspacePlanId = z.infer<typeof workspacePlanIdSchema>;

export const billingLaneSchema = z.enum([
  "operator_beta",
  "byok_only",
  "managed_hybrid",
  "enterprise",
]);
export type BillingLane = z.infer<typeof billingLaneSchema>;

export const workspaceBillingStatusSchema = z.enum(["beta", "active", "past_due", "restricted"]);
export type WorkspaceBillingStatus = z.infer<typeof workspaceBillingStatusSchema>;

export const managedCreditStateSchema = z.enum(["included", "healthy", "warning", "blocked"]);
export type ManagedCreditState = z.infer<typeof managedCreditStateSchema>;

export const terminalSessionStatusSchema = z.enum(["idle", "running", "archived"]);
export type TerminalSessionStatus = z.infer<typeof terminalSessionStatusSchema>;

export const jobTypeSchema = z.enum(["chat_turn", "sandbox_command", "build", "deploy"]);
export type JobType = z.infer<typeof jobTypeSchema>;

export const jobStatusSchema = z.enum([
  "queued",
  "running",
  "canceling",
  "awaiting_input",
  "succeeded",
  "failed",
  "canceled",
  "timed_out",
  "blocked_by_policy",
]);
export type JobStatus = z.infer<typeof jobStatusSchema>;

export const remoteExecutionStatusSchema = z.enum([
  "queued",
  "running",
  "succeeded",
  "failed",
  "timed_out",
  "canceled",
]);
export type RemoteExecutionStatus = z.infer<typeof remoteExecutionStatusSchema>;

export const approvalStateSchema = z.enum(["not_required", "pending", "approved", "rejected"]);
export type ApprovalState = z.infer<typeof approvalStateSchema>;

export const usageStatusSchema = z.enum(["estimated", "settled", "reversed"]);
export type UsageStatus = z.infer<typeof usageStatusSchema>;

export const eventTypeSchema = z.enum([
  "job.queued",
  "job.started",
  "job.cancel_requested",
  "job.canceled",
  "job.updated",
  "job.completed",
  "job.failed",
  "chat.delta",
  "chat.completed",
  "run.log",
  "usage.updated",
  "notification.created",
  "policy.blocked",
  "workspace.activation_checkpoint",
  "workspace.ai_disclosure_acknowledged",
  "workspace.billing_updated",
  "terminal.session_created",
  "terminal.session_updated",
  "terminal.command_accepted",
  "terminal.output",
  "terminal.input_sent",
  "terminal.command_finished",
  "terminal.cancel_requested",
]);
export type EventType = z.infer<typeof eventTypeSchema>;

export const deviceContextSchema = z.object({
  deviceId: z.string(),
  platform: z.string().default("mobile"),
});
export type DeviceContext = z.infer<typeof deviceContextSchema>;

export const devicePlatformSchema = z.enum(["ios", "android", "web"]);
export type DevicePlatform = z.infer<typeof devicePlatformSchema>;

export const sessionTokensSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresAt: z.string(),
  sessionId: z.string(),
  deviceId: z.string(),
});
export type SessionTokens = z.infer<typeof sessionTokensSchema>;

export const userSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  name: z.string(),
  role: roleSchema,
  createdAt: z.string(),
});
export type User = z.infer<typeof userSchema>;

export const workspaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: workspaceStatusSchema,
  planId: workspacePlanIdSchema,
  billingStatus: workspaceBillingStatusSchema,
  dailyBudgetCents: z.number().int().nonnegative(),
  dailyTokenLimit: z.number().int().nonnegative(),
  managedCreditBalanceCents: z.number().int().nonnegative(),
  lowCreditWarningCents: z.number().int().nonnegative(),
  createdAt: z.string(),
});
export type Workspace = z.infer<typeof workspaceSchema>;

export const workspaceEntitlementsSchema = z.object({
  allowBuilds: z.boolean(),
  allowByok: z.boolean(),
  allowCli: z.boolean(),
  allowDeploys: z.boolean(),
  allowManagedProviders: z.boolean(),
  billingLane: billingLaneSchema,
  launchStage: z.enum(["ready", "beta", "gated"]),
  planId: workspacePlanIdSchema,
  planLabel: z.string(),
});
export type WorkspaceEntitlements = z.infer<typeof workspaceEntitlementsSchema>;

export const projectSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  name: z.string(),
  type: z.enum(["website", "cloud-service", "mobile-app"]),
  previewUrl: z.string().nullable(),
  createdAt: z.string(),
});
export type Project = z.infer<typeof projectSchema>;

export const projectFileSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  path: z.string(),
  content: z.string(),
  updatedAt: z.string(),
});
export type ProjectFile = z.infer<typeof projectFileSchema>;

export const capabilityProfileSchema = z.object({
  streaming: z.boolean(),
  toolUse: z.enum(["native", "simulated", "none"]),
  structuredOutput: z.boolean(),
  imagesIn: z.boolean(),
  imagesOut: z.boolean(),
  maxInputTokens: z.number().int().positive(),
  maxOutputTokens: z.number().int().positive(),
});
export type CapabilityProfile = z.infer<typeof capabilityProfileSchema>;

export const providerModelSchema = z.object({
  providerId: providerIdSchema,
  modelId: z.string(),
  label: z.string(),
  byokSupported: z.boolean(),
  platformManagedSupported: z.boolean(),
  capabilities: capabilityProfileSchema,
  costTier: z.enum(["low", "medium", "high"]),
  status: z.enum(["enabled", "beta", "disabled"]),
});
export type ProviderModel = z.infer<typeof providerModelSchema>;

export const providerReadinessSchema = z.object({
  providerId: providerIdSchema,
  runtimeMode: runtimeModeSchema,
  credentialSource: providerCredentialSourceSchema,
  configured: z.boolean(),
  rolloutEnabled: z.boolean(),
  environmentManagedAvailable: z.boolean(),
  workspaceByokAvailable: z.boolean(),
  available: z.boolean(),
  liveCallable: z.boolean(),
  requestPath: providerRequestPathSchema,
  reasonCode: providerReadinessReasonSchema,
  summary: z.string(),
});
export type ProviderReadiness = z.infer<typeof providerReadinessSchema>;

export const providerCatalogEntrySchema = providerModelSchema.extend({
  credentialSource: providerCredentialSourceSchema,
  readiness: providerReadinessSchema,
});
export type ProviderCatalogEntry = z.infer<typeof providerCatalogEntrySchema>;

export const chatSessionSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  projectId: z.string().nullable(),
  title: z.string(),
  providerId: providerIdSchema,
  modelId: z.string(),
  conversationMode: conversationModeSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ChatSession = z.infer<typeof chatSessionSchema>;

export const terminalSessionSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  projectId: z.string().nullable(),
  title: z.string(),
  status: terminalSessionStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  lastCommandAt: z.string().nullable(),
  currentJobId: z.string().nullable(),
});
export type TerminalSession = z.infer<typeof terminalSessionSchema>;

export const messageRoleSchema = z.enum(["system", "user", "assistant", "tool"]);
export type MessageRole = z.infer<typeof messageRoleSchema>;

export const chatMessageSchema = z.object({
  id: z.string(),
  chatSessionId: z.string(),
  role: messageRoleSchema,
  content: z.string(),
  metadata: z.record(z.string(), z.any()).default({}),
  createdAt: z.string(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const remoteExecutionJournalSchema = z.object({
  acceptedAt: z.string(),
  adapterKind: z.literal("managed_vendor"),
  cancelDispatchedAt: z.string().nullable(),
  cancelRequestedAt: z.string().nullable(),
  cursor: z.number().int().nonnegative(),
  executionId: z.string(),
  executorKind: z.enum(["local_process", "managed_vendor"]),
  lastErrorCode: z.string().nullable(),
  lastErrorMessage: z.string().nullable(),
  lastPolledAt: z.string().nullable(),
  remoteStatus: remoteExecutionStatusSchema,
});
export type RemoteExecutionJournal = z.infer<typeof remoteExecutionJournalSchema>;

export const jobControlPayloadSchema = z.object({
  cancelRequestedAt: z.string().nullable().optional(),
  remoteExecution: remoteExecutionJournalSchema.nullable().optional(),
});
export type JobControlPayload = z.infer<typeof jobControlPayloadSchema>;

export const jobSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  projectId: z.string().nullable(),
  chatSessionId: z.string().nullable(),
  terminalSessionId: z.string().nullable(),
  type: jobTypeSchema,
  status: jobStatusSchema,
  approvalState: approvalStateSchema,
  command: z.string().nullable(),
  providerId: providerIdSchema.nullable(),
  modelId: z.string().nullable(),
  requestedBy: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  leaseOwner: z.string().nullable(),
  leaseExpiresAt: z.string().nullable(),
  lastHeartbeatAt: z.string().nullable(),
  attemptCount: z.number().int().nonnegative(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
  payload: z.record(z.string(), z.any()).default({}),
});
export type Job = z.infer<typeof jobSchema>;

export const apiJobRemoteExecutionSchema = z.object({
  adapterKind: z.enum(["managed_vendor"]).nullable().optional(),
  cancelRequestedAt: z.string().nullable().optional(),
  cursor: z.number().int().nonnegative().nullable().optional(),
  executorKind: z.enum(["local_process", "managed_vendor"]).nullable().optional(),
  postSpawnInputSupported: z.boolean().optional(),
  remoteStatus: remoteExecutionStatusSchema.nullable().optional(),
});
export type ApiJobRemoteExecution = z.infer<typeof apiJobRemoteExecutionSchema>;

export const apiJobPayloadSchema = z.object({
  cancelRequestedAt: z.string().nullable().optional(),
  previewUrl: z.string().nullable().optional(),
  remoteExecution: apiJobRemoteExecutionSchema.nullable().optional(),
});
export type ApiJobPayload = z.infer<typeof apiJobPayloadSchema>;

export const apiJobSchema = jobSchema.omit({ payload: true }).extend({
  payload: apiJobPayloadSchema,
});
export type ApiJob = z.infer<typeof apiJobSchema>;

export const auditContextSchema = z.object({
  correlationId: z.string().nullable().default(null),
  requestId: z.string().nullable().default(null),
  userId: z.string().nullable().default(null),
  projectId: z.string().nullable().default(null),
  jobId: z.string().nullable().default(null),
  chatSessionId: z.string().nullable().default(null),
  terminalSessionId: z.string().nullable().default(null),
  usageEntryId: z.string().nullable().default(null),
  runtime: z.record(z.string(), z.any()).default({}),
  policy: z.record(z.string(), z.any()).default({}),
});
export type AuditContext = z.infer<typeof auditContextSchema>;

export const streamEventSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  entityId: z.string(),
  entityType: z.enum(["chat_session", "job", "notification", "terminal_session", "workspace"]),
  seq: z.number().int().nonnegative(),
  eventType: eventTypeSchema,
  createdAt: z.string(),
  auditContext: auditContextSchema.default(() => auditContextSchema.parse({})),
  payload: z.record(z.string(), z.any()).default({}),
});
export type StreamEvent = z.infer<typeof streamEventSchema>;

export const adminAuditEventSchema = z.object({
  id: z.string(),
  kind: z.literal("stream_event"),
  workspaceId: z.string(),
  entityId: z.string(),
  entityType: z.enum(["chat_session", "job", "notification", "terminal_session", "workspace"]),
  seq: z.number().int().nonnegative(),
  eventType: eventTypeSchema,
  createdAt: z.string(),
  auditContext: auditContextSchema.default(() => auditContextSchema.parse({})),
  summary: z.string(),
  details: z.record(z.string(), z.any()).default({}),
});
export type AdminAuditEvent = z.infer<typeof adminAuditEventSchema>;

export const usageLedgerEntrySchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  userId: z.string(),
  jobId: z.string().nullable(),
  providerId: providerIdSchema.nullable(),
  modelId: z.string().nullable(),
  category: z.enum(["chat", "run", "build", "deploy", "storage"]),
  estimateTokens: z.number().int().nonnegative(),
  actualTokens: z.number().int().nonnegative(),
  estimateCostCents: z.number().int().nonnegative(),
  actualCostCents: z.number().int().nonnegative(),
  status: usageStatusSchema,
  metadata: z.record(z.string(), z.any()).default({}),
  createdAt: z.string(),
});
export type UsageLedgerEntry = z.infer<typeof usageLedgerEntrySchema>;

export const notificationRoutePayloadSchema = z.object({
  path: z.string().optional(),
  screen: z.enum(["usage", "inbox", "runs", "terminal", "chat", "project", "more"]).optional(),
  workspaceId: z.string().optional(),
  entityType: z.enum(["job", "workspace", "chat_session", "terminal_session", "notification"]).optional(),
  entityId: z.string().optional(),
  jobId: z.string().optional(),
  chatSessionId: z.string().optional(),
  terminalSessionId: z.string().optional(),
  projectId: z.string().optional(),
  notificationId: z.string().optional(),
});
export type NotificationRoutePayload = z.infer<typeof notificationRoutePayloadSchema>;

export const notificationSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  userId: z.string(),
  title: z.string(),
  body: z.string(),
  kind: z.enum(["job", "usage", "policy", "security"]),
  entityType: z.enum(["job", "workspace", "chat_session", "terminal_session"]),
  entityId: z.string(),
  readAt: z.string().nullable(),
  createdAt: z.string(),
  payload: z.record(z.string(), z.any()).default({}),
});
export type Notification = z.infer<typeof notificationSchema>;

export const notificationDeviceSchema = z.object({
  id: z.string(),
  userId: z.string(),
  deviceId: z.string(),
  workspaceId: z.string().nullable(),
  platform: devicePlatformSchema,
  pushTokenHint: z.string(),
  appVersion: z.string().nullable(),
  locale: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  lastSeenAt: z.string(),
  revokedAt: z.string().nullable(),
});
export type NotificationDevice = z.infer<typeof notificationDeviceSchema>;

export const notificationDeliveryStatusSchema = z.enum([
  "pending",
  "processing",
  "receipt_pending",
  "delivered",
  "skipped",
  "failed",
]);
export type NotificationDeliveryStatus = z.infer<typeof notificationDeliveryStatusSchema>;

export const notificationDeliverySchema = z.object({
  id: z.string(),
  notificationId: z.string(),
  workspaceId: z.string(),
  userId: z.string(),
  deviceId: z.string(),
  status: notificationDeliveryStatusSchema,
  attemptCount: z.number().int().nonnegative(),
  lastAttemptAt: z.string().nullable(),
  deliveredAt: z.string().nullable(),
  skippedAt: z.string().nullable(),
  lastError: z.string().nullable(),
  lastResponse: z.record(z.string(), z.any()).default({}),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type NotificationDelivery = z.infer<typeof notificationDeliverySchema>;

export const notificationDeliveryAttemptStatusSchema = z.enum([
  "started",
  "receipt_pending",
  "delivered",
  "skipped",
  "failed",
]);
export type NotificationDeliveryAttemptStatus = z.infer<typeof notificationDeliveryAttemptStatusSchema>;

export const notificationDeliveryAttemptSchema = z.object({
  id: z.string(),
  deliveryId: z.string(),
  notificationId: z.string(),
  workspaceId: z.string(),
  userId: z.string(),
  deviceId: z.string(),
  provider: z.enum(["expo", "unsupported"]),
  outcome: notificationDeliveryAttemptStatusSchema,
  requestId: z.string().nullable(),
  response: z.record(z.string(), z.any()).default({}),
  errorMessage: z.string().nullable(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
});
export type NotificationDeliveryAttempt = z.infer<typeof notificationDeliveryAttemptSchema>;

export const notificationDeliveryClaimSchema = z.object({
  delivery: notificationDeliverySchema,
  notification: notificationSchema,
  device: notificationDeviceSchema.extend({
    pushTokenCiphertext: z.string(),
  }),
  attempt: notificationDeliveryAttemptSchema.optional(),
});
export type NotificationDeliveryClaim = z.infer<typeof notificationDeliveryClaimSchema>;

export const riskEventSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  userId: z.string().nullable(),
  jobId: z.string().nullable(),
  severity: z.enum(["low", "medium", "high", "critical"]),
  score: z.number().min(0).max(100),
  reason: z.string(),
  action: z.enum(["observe", "step_up", "block", "suspend"]),
  status: z.enum(["open", "acknowledged", "resolved"]),
  acknowledgedAt: z.string().nullable(),
  acknowledgedByUserId: z.string().nullable(),
  resolvedAt: z.string().nullable(),
  resolvedByUserId: z.string().nullable(),
  resolutionNote: z.string().nullable(),
  createdAt: z.string(),
  payload: z.record(z.string(), z.any()).default({}),
});
export type RiskEvent = z.infer<typeof riskEventSchema>;

export const usageSummarySchema = z.object({
  workspaceId: z.string(),
  day: z.string(),
  estimatedCostCents: z.number().int().nonnegative(),
  settledCostCents: z.number().int().nonnegative(),
  estimatedTokens: z.number().int().nonnegative(),
  settledTokens: z.number().int().nonnegative(),
  dailyBudgetCents: z.number().int().nonnegative(),
  dailyTokenLimit: z.number().int().nonnegative(),
  billingStatus: workspaceBillingStatusSchema,
  planId: workspacePlanIdSchema,
  managedCreditBalanceCents: z.number().int().nonnegative(),
  managedCreditCommittedCents: z.number().int().nonnegative(),
  lowCreditWarningCents: z.number().int().nonnegative(),
});
export type UsageSummary = z.infer<typeof usageSummarySchema>;

export const billingSummarySchema = z.object({
  billingStatus: workspaceBillingStatusSchema,
  entitlements: workspaceEntitlementsSchema,
  lowCreditWarningCents: z.number().int().nonnegative(),
  managedCreditBalanceCents: z.number().int().nonnegative(),
  managedCreditCommittedCents: z.number().int().nonnegative(),
  managedCreditState: managedCreditStateSchema,
  managedCreditsRemainingCents: z.number().int().nonnegative(),
  planNotice: z.string(),
  upgradeChannel: z.enum(["operator_admin", "web_contact", "not_available_in_app"]),
});
export type BillingSummary = z.infer<typeof billingSummarySchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.record(z.string(), z.any()).optional(),
    retryable: z.boolean().default(false),
    requestId: z.string(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
