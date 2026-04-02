import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import type {
  AuditContext,
  ApprovalState,
  ChatMessage,
  ChatSession,
  ConversationMode,
  Job,
  JobStatus,
  JobType,
  Notification,
  NotificationDelivery,
  NotificationDeliveryAttempt,
  NotificationDeliveryAttemptStatus,
  NotificationDeliveryClaim,
  NotificationDeliveryStatus,
  NotificationDevice,
  Project,
  ProjectFile,
  ProviderId,
  RemoteExecutionJournal,
  RemoteExecutionStatus,
  RiskEvent,
  Role,
  StreamEvent,
  TerminalSession,
  TerminalSessionStatus,
  UsageLedgerEntry,
  UsageStatus,
  User,
  Workspace,
  WorkspaceStatus,
} from "@flaude/contracts";
import { defaultWorkspaceLimits, getWorkspaceDefaults, hashToken } from "@flaude/security";

type JsonRecord = Record<string, unknown>;
type QueryResult<Row> = { rows: Row[] };
type NormalizedJobControlPayload = {
  cancelRequestedAt: string | null;
  remoteExecution: RemoteExecutionJournal | null;
};
type RemoteExecutionJournalUpdate = {
  acceptedAt?: string | undefined;
  adapterKind?: "managed_vendor" | undefined;
  cancelDispatchedAt?: string | null | undefined;
  cancelRequestedAt?: string | null | undefined;
  cursor?: number | undefined;
  executionId: string;
  executorKind?: "local_process" | "managed_vendor" | undefined;
  lastErrorCode?: string | null | undefined;
  lastErrorMessage?: string | null | undefined;
  lastPolledAt?: string | null | undefined;
  remoteStatus?: RemoteExecutionStatus | undefined;
};

type DatabaseAdapter = {
  close: () => Promise<void>;
  exec: (sql: string) => Promise<void>;
  query: <Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ) => Promise<QueryResult<Row>>;
};

type SessionRecord = {
  id: string;
  userId: string;
  deviceId: string;
  refreshTokenHash: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string;
  revokedAt: string | null;
  stepUpUntil: string | null;
  lastIp: string | null;
  lastUserAgent: string | null;
  riskScore: number;
};

type ProviderKeyRecord = {
  id: string;
  workspaceId: string;
  userId: string;
  providerId: ProviderId;
  label: string;
  secretCiphertext: string;
  secretHint: string;
  createdAt: string;
  updatedAt: string;
};

type WorkspaceBillingEventRecord = {
  id: string;
  workspaceId: string;
  userId: string;
  eventType: "credit_adjusted" | "plan_changed" | "status_changed";
  balanceAfterCents: number;
  deltaCents: number | null;
  fromValue: string | null;
  toValue: string | null;
  metadata: JsonRecord;
  createdAt: string;
};

type NotificationDeviceRecord = {
  id: string;
  userId: string;
  deviceId: string;
  workspaceId: string | null;
  platform: NotificationDevice["platform"];
  pushTokenCiphertext: string;
  pushTokenHint: string;
  appVersion: string | null;
  locale: string | null;
  createdAt: string;
  updatedAt: string;
  lastSeenAt: string;
  revokedAt: string | null;
};

type NotificationDeliveryRecord = {
  id: string;
  notificationId: string;
  workspaceId: string;
  userId: string;
  deviceId: string;
  status: NotificationDeliveryStatus;
  attemptCount: number;
  lastAttemptAt: string | null;
  deliveredAt: string | null;
  skippedAt: string | null;
  lastError: string | null;
  lastResponse: JsonRecord;
  createdAt: string;
  updatedAt: string;
};

type NotificationDeliveryAttemptRecord = {
  id: string;
  deliveryId: string;
  notificationId: string;
  workspaceId: string;
  userId: string;
  deviceId: string;
  provider: "expo" | "unsupported";
  outcome: NotificationDeliveryAttemptStatus;
  requestId: string | null;
  response: JsonRecord;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string | null;
};

type NotificationDeliveryHistoryRecord = {
  attempts: NotificationDeliveryAttempt[];
  delivery: NotificationDelivery;
  device: NotificationDevice;
  notification: Notification;
};

type ArtifactRecord = {
  id: string;
  workspaceId: string;
  projectId: string | null;
  jobId: string | null;
  kind: "preview" | "build" | "deploy" | "log";
  path: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
  expiresAt: string | null;
  metadata: JsonRecord;
};

type IdempotencyRecord = {
  id: string;
  scope: string;
  keyHash: string;
  requestHash: string;
  responseJson: JsonRecord | null;
  createdAt: string;
};

type AiDisclosureAcknowledgementRecord = {
  id: string;
  userId: string;
  workspaceId: string;
  providerId: ProviderId;
  providerLabel: string;
  modelId: string;
  modelLabel: string;
  credentialSource: "environment_managed" | "workspace_byok" | "mock" | "unavailable";
  requestPath: "disabled" | "live" | "mock";
  threadLabel: string;
  firstAcknowledgedAt: string;
  acknowledgedAt: string;
  lastDeviceId: string | null;
};

export type BeginIdempotencyResult =
  | { state: "claimed" }
  | { state: "completed"; responseJson: JsonRecord }
  | { state: "mismatch" }
  | { state: "pending" };

type CreateWorkspaceInput = {
  name: string;
  ownerUserId: string;
  billingStatus?: Workspace["billingStatus"];
  dailyBudgetCents?: number;
  dailyTokenLimit?: number;
  lowCreditWarningCents?: number;
  managedCreditBalanceCents?: number;
  planId?: Workspace["planId"];
};

type CreateProjectInput = {
  workspaceId: string;
  name: string;
  type: Project["type"];
  previewUrl?: string | null;
};

type CreateChatSessionInput = {
  workspaceId: string;
  projectId?: string | null;
  title: string;
  providerId: ProviderId;
  modelId: string;
  conversationMode?: ConversationMode;
};

type UpdateChatSessionInput = {
  projectId?: string | null;
  title?: string;
  providerId?: ProviderId;
  modelId?: string;
  conversationMode?: ConversationMode;
};

type CreateTerminalSessionInput = {
  workspaceId: string;
  projectId?: string | null;
  title: string;
};

type UpdateTerminalSessionInput = {
  currentJobId?: string | null;
  lastCommandAt?: string | null;
  projectId?: string | null;
  status?: TerminalSessionStatus;
  title?: string;
  updatedAt?: string;
};

type CreateJobInput = {
  id?: string;
  workspaceId: string;
  projectId?: string | null;
  chatSessionId?: string | null;
  terminalSessionId?: string | null;
  type: JobType;
  requestedBy: string;
  command?: string | null;
  providerId?: ProviderId | null;
  modelId?: string | null;
  approvalState?: ApprovalState;
  idempotencyKey: string;
  payload?: JsonRecord;
};

type UpdateJobInput = {
  status?: JobStatus;
  approvalState?: ApprovalState;
  startedAt?: string | null;
  finishedAt?: string | null;
  leaseOwner?: string | null;
  leaseExpiresAt?: string | null;
  lastHeartbeatAt?: string | null;
  attemptCount?: number;
  errorCode?: string | null;
  errorMessage?: string | null;
  payload?: JsonRecord;
};

type ClaimNextRunnableJobResult = {
  claimedFromStatus: JobStatus;
  job: Job;
};

type JobRow = {
  id: string;
  workspace_id: string;
  project_id: string | null;
  chat_session_id: string | null;
  terminal_session_id: string | null;
  type: JobType;
  status: JobStatus;
  approval_state: ApprovalState;
  command: string | null;
  provider_id: ProviderId | null;
  model_id: string | null;
  requested_by: string;
  payload: unknown;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  finished_at: string | null;
  error_code: string | null;
  error_message: string | null;
  lease_owner: string | null;
  lease_expires_at: string | null;
  last_heartbeat_at: string | null;
  attempt_count: number;
};

type CreateUsageEntryInput = {
  workspaceId: string;
  userId: string;
  jobId?: string | null;
  providerId?: ProviderId | null;
  modelId?: string | null;
  category: UsageLedgerEntry["category"];
  estimateTokens?: number;
  actualTokens?: number;
  estimateCostCents?: number;
  actualCostCents?: number;
  status?: UsageStatus;
  metadata?: JsonRecord;
};

type CreateNotificationInput = {
  workspaceId: string;
  userId: string;
  title: string;
  body: string;
  kind: Notification["kind"];
  entityType: Notification["entityType"];
  entityId: string;
  payload?: JsonRecord;
};

type CreateRiskEventInput = {
  workspaceId: string;
  userId?: string | null;
  jobId?: string | null;
  severity: RiskEvent["severity"];
  score: number;
  reason: string;
  action: RiskEvent["action"];
  payload?: JsonRecord;
};

type CreateOrMergeRiskEventInput = CreateRiskEventInput & {
  aggregationKey: string;
};

type AcknowledgeRiskEventInput = {
  id: string;
  acknowledgedByUserId: string;
  resolutionNote?: string | null;
};

type ResolveRiskEventInput = {
  id: string;
  resolvedByUserId: string;
  resolutionNote?: string | null;
};

type AppendEventInput = {
  workspaceId: string;
  entityType: StreamEvent["entityType"];
  entityId: string;
  eventType: StreamEvent["eventType"];
  auditContext?: AuditContext;
  payload?: JsonRecord;
};

type ListWorkspaceEventsOptions = {
  chatSessionId?: string | null;
  correlationId?: string | null;
  cursor?: string | null;
  entityType?: StreamEvent["entityType"] | null;
  eventType?: StreamEvent["eventType"] | null;
  jobId?: string | null;
  limit?: number;
  projectId?: string | null;
  requestId?: string | null;
  terminalSessionId?: string | null;
};

let lastNowIsoMs = 0;

function nowIso() {
  const nowMs = Date.now();
  const nextMs = nowMs <= lastNowIsoMs ? lastNowIsoMs + 1 : nowMs;
  lastNowIsoMs = nextMs;
  return new Date(nextMs).toISOString();
}

function dateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function pickUpdateValue<T extends object, K extends keyof T>(input: T, key: K, fallback: T[K]) {
  return Object.prototype.hasOwnProperty.call(input, key) && input[key] !== undefined ? input[key] : fallback;
}

function isTerminalJobStatus(status: JobStatus) {
  return ["succeeded", "failed", "canceled", "timed_out", "blocked_by_policy"].includes(status);
}

function isRemoteExecutionStatus(value: unknown): value is RemoteExecutionStatus {
  return (
    value === "queued" ||
    value === "running" ||
    value === "succeeded" ||
    value === "failed" ||
    value === "timed_out" ||
    value === "canceled"
  );
}

function isRemoteExecutionJournal(value: unknown): value is RemoteExecutionJournal {
  if (!value || typeof value !== "object") {
    return false;
  }

  const journal = value as Record<string, unknown>;
  return (
    journal.adapterKind === "managed_vendor" &&
    typeof journal.acceptedAt === "string" &&
    (journal.cancelDispatchedAt === null || typeof journal.cancelDispatchedAt === "string") &&
    (journal.cancelRequestedAt === null || typeof journal.cancelRequestedAt === "string") &&
    typeof journal.cursor === "number" &&
    typeof journal.executionId === "string" &&
    (journal.executorKind === "local_process" || journal.executorKind === "managed_vendor") &&
    (journal.lastErrorCode === null || typeof journal.lastErrorCode === "string") &&
    (journal.lastErrorMessage === null || typeof journal.lastErrorMessage === "string") &&
    (journal.lastPolledAt === null || typeof journal.lastPolledAt === "string") &&
    isRemoteExecutionStatus(journal.remoteStatus)
  );
}

function getJobControlPayload(payload: JsonRecord): NormalizedJobControlPayload {
  const remoteExecution = isRemoteExecutionJournal(payload.remoteExecution) ? payload.remoteExecution : null;
  const cancelRequestedAt =
    typeof payload.cancelRequestedAt === "string"
      ? payload.cancelRequestedAt
      : remoteExecution?.cancelRequestedAt ?? null;

  return {
    cancelRequestedAt,
    remoteExecution,
  };
}

function mergeJobPayload(existing: JsonRecord, patch?: JsonRecord) {
  return patch ? { ...existing, ...patch } : existing;
}

function getRemoteExecutionPhase(status: RemoteExecutionStatus) {
  switch (status) {
    case "queued":
      return 0;
    case "running":
      return 1;
    default:
      return 2;
  }
}

function mergeTimestampEarliest(current: string | null, next: string | null) {
  if (!current) {
    return next;
  }
  if (!next) {
    return current;
  }
  return current <= next ? current : next;
}

function mergeTimestampLatest(current: string | null, next: string | null) {
  if (!current) {
    return next;
  }
  if (!next) {
    return current;
  }
  return current >= next ? current : next;
}

function mergeRemoteExecutionJournal(
  current: RemoteExecutionJournal | null,
  update: RemoteExecutionJournalUpdate,
  fallbackCancelRequestedAt: string | null,
): RemoteExecutionJournal {
  if (!current) {
    if (
      typeof update.acceptedAt !== "string" ||
      update.adapterKind !== "managed_vendor" ||
      typeof update.cursor !== "number" ||
      (update.executorKind !== "local_process" && update.executorKind !== "managed_vendor") ||
      !isRemoteExecutionStatus(update.remoteStatus)
    ) {
      throw Object.assign(new Error("Remote execution update arrived before sandbox acceptance."), {
        code: "stale_state",
      });
    }

    return {
      acceptedAt: update.acceptedAt,
      adapterKind: "managed_vendor" as const,
      cancelDispatchedAt: update.cancelDispatchedAt ?? null,
      cancelRequestedAt: mergeTimestampEarliest(update.cancelRequestedAt ?? null, fallbackCancelRequestedAt),
      cursor: update.cursor,
      executionId: update.executionId,
      executorKind: update.executorKind,
      lastErrorCode: update.lastErrorCode ?? null,
      lastErrorMessage: update.lastErrorMessage ?? null,
      lastPolledAt: update.lastPolledAt ?? null,
      remoteStatus: update.remoteStatus,
    } satisfies RemoteExecutionJournal;
  }

  const nextPhase =
    update.remoteStatus && isRemoteExecutionStatus(update.remoteStatus)
      ? getRemoteExecutionPhase(update.remoteStatus)
      : getRemoteExecutionPhase(current.remoteStatus);
  const currentPhase = getRemoteExecutionPhase(current.remoteStatus);

  return {
    acceptedAt: current.acceptedAt,
    adapterKind: current.adapterKind,
    cancelDispatchedAt: mergeTimestampEarliest(current.cancelDispatchedAt, update.cancelDispatchedAt ?? null),
    cancelRequestedAt: mergeTimestampEarliest(
      current.cancelRequestedAt,
      mergeTimestampEarliest(update.cancelRequestedAt ?? null, fallbackCancelRequestedAt),
    ),
    cursor:
      typeof update.cursor === "number" && Number.isFinite(update.cursor) ? Math.max(current.cursor, update.cursor) : current.cursor,
    executionId: current.executionId,
    executorKind:
      update.executorKind === "local_process" || update.executorKind === "managed_vendor"
        ? update.executorKind
        : current.executorKind,
    lastErrorCode: update.lastErrorCode ?? current.lastErrorCode ?? null,
    lastErrorMessage: update.lastErrorMessage ?? current.lastErrorMessage ?? null,
    lastPolledAt: mergeTimestampLatest(current.lastPolledAt, update.lastPolledAt ?? null),
    remoteStatus:
      update.remoteStatus && isRemoteExecutionStatus(update.remoteStatus) && nextPhase >= currentPhase
        ? currentPhase === nextPhase && currentPhase === 2
          ? current.remoteStatus
          : update.remoteStatus
        : current.remoteStatus,
  } satisfies RemoteExecutionJournal;
}

function parseJson<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) {
    return fallback;
  }

  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }

  if (typeof value === "object") {
    return value as T;
  }

  return fallback;
}

function stringifyJson(value: unknown) {
  return JSON.stringify(value ?? {});
}

function getRiskEventSortExpression() {
  return `coalesce(payload->>'lastSeenAt', payload->'aggregation'->>'lastSeenAt', created_at) desc, created_at desc`;
}

function isUniqueConstraintError(error: unknown) {
  if (!error || typeof error !== "object") {
    return false;
  }

  const candidate = error as { code?: string; message?: string };
  return candidate.code === "23505" || candidate.message?.toLowerCase().includes("unique constraint") === true;
}

function emptyAuditContext(): AuditContext {
  return {
    correlationId: null,
    requestId: null,
    userId: null,
    projectId: null,
    jobId: null,
    chatSessionId: null,
    terminalSessionId: null,
    usageEntryId: null,
    runtime: {},
    policy: {},
  };
}

export function isPostgresDatabaseUrl(value: string) {
  return value.startsWith("postgres://") || value.startsWith("postgresql://");
}

export function normalizeDatabaseUrl(value: string) {
  return isPostgresDatabaseUrl(value) ? value : resolve(value.replace(/^file:/, ""));
}

class PGliteAdapter implements DatabaseAdapter {
  constructor(private readonly db: PGlite) {}

  async close() {
    await this.db.close();
  }

  async exec(sql: string) {
    await this.db.exec(sql);
  }

  async query<Row extends Record<string, unknown> = Record<string, unknown>>(sql: string, params: unknown[] = []) {
    return this.db.query<Row>(sql, params);
  }
}

class PostgresAdapter implements DatabaseAdapter {
  constructor(private readonly pool: Pool) {}

  async close() {
    await this.pool.end();
  }

  async exec(sql: string) {
    await this.pool.query(sql);
  }

  async query<Row extends Record<string, unknown> = Record<string, unknown>>(sql: string, params: unknown[] = []) {
    const result = await this.pool.query<Row>(sql, params);
    return { rows: result.rows };
  }
}

export class FlaudeStore {
  private constructor(private readonly db: DatabaseAdapter) {}

  static async create(connection: string) {
    const normalizedConnection = normalizeDatabaseUrl(connection);
    const adapter = isPostgresDatabaseUrl(normalizedConnection)
      ? new PostgresAdapter(new Pool({ connectionString: normalizedConnection, max: 10 }))
      : await (async () => {
          await mkdir(dirname(normalizedConnection), { recursive: true });
          return new PGliteAdapter(new PGlite(normalizedConnection));
        })();
    const store = new FlaudeStore(adapter);
    await store.init();
    return store;
  }

  async close() {
    await this.db.close();
  }

  private async init() {
    await this.db.exec(`
      create table if not exists users (
        id text primary key,
        email text not null unique,
        name text not null,
        role text not null,
        password_hash text not null,
        created_at text not null
      );

      create table if not exists user_identities (
        id text primary key,
        user_id text not null,
        provider text not null,
        subject text not null,
        email text,
        created_at text not null,
        updated_at text not null,
        unique(provider, subject),
        unique(user_id, provider)
      );

      create table if not exists sessions (
        id text primary key,
        user_id text not null,
        device_id text not null,
        refresh_token_hash text not null unique,
        created_at text not null,
        expires_at text not null,
        last_seen_at text not null,
        revoked_at text,
        step_up_until text,
        last_ip text,
        last_user_agent text,
        risk_score integer not null default 0
      );

      create table if not exists workspaces (
        id text primary key,
        name text not null,
        status text not null,
        plan_id text not null default 'beta_byok',
        billing_status text not null default 'beta',
        daily_budget_cents integer not null,
        daily_token_limit integer not null,
        managed_credit_balance_cents integer not null default 0,
        low_credit_warning_cents integer not null default 300,
        created_at text not null
      );

      alter table workspaces add column if not exists plan_id text not null default 'beta_byok';
      alter table workspaces add column if not exists billing_status text not null default 'beta';
      alter table workspaces add column if not exists managed_credit_balance_cents integer not null default 0;
      alter table workspaces add column if not exists low_credit_warning_cents integer not null default 300;

      create table if not exists memberships (
        id text primary key,
        workspace_id text not null,
        user_id text not null,
        role text not null,
        created_at text not null,
        unique(workspace_id, user_id)
      );

      create table if not exists projects (
        id text primary key,
        workspace_id text not null,
        name text not null,
        type text not null,
        preview_url text,
        created_at text not null
      );

      create table if not exists project_files (
        id text primary key,
        project_id text not null,
        path text not null,
        content text not null,
        updated_at text not null,
        unique(project_id, path)
      );

      create table if not exists chat_sessions (
        id text primary key,
        workspace_id text not null,
        project_id text,
        title text not null,
        provider_id text not null,
        model_id text not null,
        conversation_mode text not null default 'planning',
        created_at text not null,
        updated_at text not null
      );

      alter table chat_sessions add column if not exists conversation_mode text not null default 'planning';

      create table if not exists terminal_sessions (
        id text primary key,
        workspace_id text not null,
        project_id text,
        title text not null,
        status text not null,
        created_at text not null,
        updated_at text not null,
        last_command_at text,
        current_job_id text
      );

      create index if not exists idx_terminal_sessions_workspace_updated_at
        on terminal_sessions(workspace_id, updated_at);

      create table if not exists messages (
        id text primary key,
        chat_session_id text not null,
        role text not null,
        content text not null,
        metadata jsonb not null default '{}'::jsonb,
        created_at text not null
      );

      create table if not exists jobs (
        id text primary key,
        workspace_id text not null,
        project_id text,
        chat_session_id text,
        terminal_session_id text,
        type text not null,
        status text not null,
        approval_state text not null,
        command text,
        provider_id text,
        model_id text,
        requested_by text not null,
        idempotency_key text not null,
        payload jsonb not null default '{}'::jsonb,
        created_at text not null,
        updated_at text not null,
        started_at text,
        finished_at text,
        lease_owner text,
        lease_expires_at text,
        last_heartbeat_at text,
        attempt_count integer not null default 0,
        error_code text,
        error_message text
      );

      alter table jobs add column if not exists lease_owner text;
      alter table jobs add column if not exists lease_expires_at text;
      alter table jobs add column if not exists last_heartbeat_at text;
      alter table jobs add column if not exists attempt_count integer not null default 0;
      alter table jobs add column if not exists terminal_session_id text;

      create index if not exists idx_jobs_status_created_at on jobs(status, created_at);
      create index if not exists idx_jobs_workspace_created_at on jobs(workspace_id, created_at);
      create index if not exists idx_jobs_lease_expires_at on jobs(lease_expires_at);
      create index if not exists idx_jobs_terminal_session_created_at on jobs(terminal_session_id, created_at);

      create table if not exists events (
        id text primary key,
        workspace_id text not null,
        entity_type text not null,
        entity_id text not null,
        seq integer not null,
        event_type text not null,
        audit_context jsonb not null default '{}'::jsonb,
        payload jsonb not null default '{}'::jsonb,
        created_at text not null,
        unique(entity_type, entity_id, seq)
      );

      alter table events add column if not exists audit_context jsonb not null default '{}'::jsonb;

      create index if not exists idx_events_entity on events(entity_type, entity_id, seq);
      create index if not exists idx_events_workspace_created_at on events(workspace_id, created_at);

      create table if not exists usage_entries (
        id text primary key,
        workspace_id text not null,
        user_id text not null,
        job_id text,
        provider_id text,
        model_id text,
        category text not null,
        estimate_tokens integer not null default 0,
        actual_tokens integer not null default 0,
        estimate_cost_cents integer not null default 0,
        actual_cost_cents integer not null default 0,
        status text not null,
        metadata jsonb not null default '{}'::jsonb,
        created_at text not null
      );

      create index if not exists idx_usage_workspace_created_at on usage_entries(workspace_id, created_at);

      create table if not exists notifications (
        id text primary key,
        workspace_id text not null,
        user_id text not null,
        title text not null,
        body text not null,
        kind text not null,
        entity_type text not null,
        entity_id text not null,
        read_at text,
        created_at text not null,
        payload jsonb not null default '{}'::jsonb
      );

      create table if not exists notification_devices (
        id text primary key,
        user_id text not null,
        device_id text not null,
        workspace_id text,
        platform text not null,
        push_token_ciphertext text not null,
        push_token_hint text not null,
        app_version text,
        locale text,
        created_at text not null,
        updated_at text not null,
        last_seen_at text not null,
        revoked_at text,
        unique(user_id, device_id)
      );

      create table if not exists notification_deliveries (
        id text primary key,
        notification_id text not null,
        workspace_id text not null,
        user_id text not null,
        device_id text not null,
        status text not null,
        attempt_count integer not null default 0,
        last_attempt_at text,
        delivered_at text,
        skipped_at text,
        last_error text,
        last_response jsonb not null default '{}'::jsonb,
        created_at text not null,
        updated_at text not null,
        unique(notification_id, device_id)
      );

      create index if not exists idx_notification_deliveries_status_created_at
        on notification_deliveries(status, created_at);
      create index if not exists idx_notification_deliveries_notification
        on notification_deliveries(notification_id, device_id);

      create table if not exists notification_delivery_attempts (
        id text primary key,
        delivery_id text not null,
        notification_id text not null,
        workspace_id text not null,
        user_id text not null,
        device_id text not null,
        provider text not null,
        outcome text not null,
        request_id text,
        response jsonb not null default '{}'::jsonb,
        error_message text,
        started_at text not null,
        finished_at text
      );

      create index if not exists idx_notification_delivery_attempts_delivery
        on notification_delivery_attempts(delivery_id, started_at);

      create table if not exists risk_events (
        id text primary key,
        workspace_id text not null,
        user_id text,
        job_id text,
        severity text not null,
        score integer not null,
        reason text not null,
        action text not null,
        status text not null default 'open',
        acknowledged_at text,
        acknowledged_by_user_id text,
        resolved_at text,
        resolved_by_user_id text,
        resolution_note text,
        created_at text not null,
        payload jsonb not null default '{}'::jsonb
      );

      create table if not exists provider_keys (
        id text primary key,
        workspace_id text not null,
        user_id text not null,
        provider_id text not null,
        label text not null,
        secret_ciphertext text not null,
        secret_hint text not null,
        created_at text not null,
        updated_at text not null,
        unique(workspace_id, provider_id)
      );

      create table if not exists workspace_billing_events (
        id text primary key,
        workspace_id text not null,
        user_id text not null,
        event_type text not null,
        balance_after_cents integer not null,
        delta_cents integer,
        from_value text,
        to_value text,
        metadata jsonb not null default '{}'::jsonb,
        created_at text not null
      );

      create table if not exists artifacts (
        id text primary key,
        workspace_id text not null,
        project_id text,
        job_id text,
        kind text not null,
        path text not null,
        content_type text not null,
        size_bytes integer not null,
        created_at text not null,
        expires_at text,
        metadata jsonb not null default '{}'::jsonb
      );

      create table if not exists idempotency_keys (
        id text primary key,
        scope text not null,
        key_hash text not null,
        request_hash text not null,
        response_json jsonb,
        created_at text not null,
        unique(scope, key_hash)
      );

      create table if not exists ai_disclosure_acknowledgements (
        id text primary key,
        user_id text not null references users(id) on delete cascade,
        workspace_id text not null references workspaces(id) on delete cascade,
        provider_id text not null,
        provider_label text not null,
        model_id text not null,
        model_label text not null,
        credential_source text not null,
        request_path text not null,
        thread_label text not null,
        first_acknowledged_at text not null,
        acknowledged_at text not null,
        last_device_id text,
        unique(user_id, workspace_id, provider_id)
      );
    `);
    await this.db.exec(`
      create index if not exists idx_ai_disclosure_workspace_user
      on ai_disclosure_acknowledgements(workspace_id, user_id, acknowledged_at desc);
    `);

    await this.db.exec(`
      alter table jobs
      add column if not exists lease_owner text;
    `);
    await this.db.exec(`
      alter table jobs
      add column if not exists lease_expires_at text;
    `);
    await this.db.exec(`
      alter table jobs
      add column if not exists last_heartbeat_at text;
    `);
    await this.db.exec(`
      alter table jobs
      add column if not exists attempt_count integer not null default 0;
    `);
    await this.db.exec(`
      alter table jobs
      add column if not exists terminal_session_id text;
    `);
    await this.db.exec(`
      create index if not exists idx_jobs_running_leases
      on jobs(status, type, lease_expires_at, created_at);
    `);
    await this.db.exec(`
      create index if not exists idx_jobs_terminal_session_created_at
      on jobs(terminal_session_id, created_at);
    `);

    await this.db.exec(`
      alter table usage_entries
      add column if not exists metadata jsonb not null default '{}'::jsonb;
    `);

    await this.db.exec(`
      alter table risk_events
      add column if not exists status text not null default 'open';
    `);
    await this.db.exec(`
      alter table risk_events
      add column if not exists acknowledged_at text;
    `);
    await this.db.exec(`
      alter table risk_events
      add column if not exists acknowledged_by_user_id text;
    `);
    await this.db.exec(`
      alter table risk_events
      add column if not exists resolved_at text;
    `);
    await this.db.exec(`
      alter table risk_events
      add column if not exists resolved_by_user_id text;
    `);
    await this.db.exec(`
      alter table risk_events
      add column if not exists resolution_note text;
    `);
  }

  async registerUser(input: { email: string; name: string; passwordHash: string; role?: Role }) {
    const existing = await this.getUserByEmail(input.email);
    if (existing) {
      throw new Error("USER_EXISTS");
    }

    const createdAt = nowIso();
    const user: User = {
      id: `user_${randomUUID()}`,
      email: input.email.toLowerCase(),
      name: input.name,
      role: input.role ?? "owner",
      createdAt,
    };

    await this.db.query(
      `insert into users (id, email, name, role, password_hash, created_at)
       values ($1, $2, $3, $4, $5, $6)`,
      [user.id, user.email, user.name, user.role, input.passwordHash, createdAt],
    );

    return user;
  }

  async getUserByEmail(email: string) {
    const result = await this.db.query<{
      id: string;
      email: string;
      name: string;
      role: Role;
      created_at: string;
      password_hash: string;
    }>(
      `select id, email, name, role, created_at, password_hash from users where email = $1 limit 1`,
      [email.toLowerCase()],
    );

    const row = result.rows[0];
    if (!row) {
      return null;
    }

    return {
      passwordHash: row.password_hash,
      user: {
        id: row.id,
        email: row.email,
        name: row.name,
        role: row.role,
        createdAt: row.created_at,
      } satisfies User,
    };
  }

  async getUserById(userId: string) {
    const result = await this.db.query<{ id: string; email: string; name: string; role: Role; created_at: string }>(
      `select id, email, name, role, created_at from users where id = $1 limit 1`,
      [userId],
    );
    const row = result.rows[0];
    return row
      ? ({
          id: row.id,
          email: row.email,
          name: row.name,
          role: row.role,
          createdAt: row.created_at,
        } satisfies User)
      : null;
  }

  async getUserAuthById(userId: string) {
    const result = await this.db.query<{
      id: string;
      email: string;
      name: string;
      role: Role;
      created_at: string;
      password_hash: string;
    }>(`select id, email, name, role, created_at, password_hash from users where id = $1 limit 1`, [userId]);

    const row = result.rows[0];
    if (!row) {
      return null;
    }

    return {
      passwordHash: row.password_hash,
      user: {
        id: row.id,
        email: row.email,
        name: row.name,
        role: row.role,
        createdAt: row.created_at,
      } satisfies User,
      };
  }

  async getUserByIdentity(provider: "apple" | "google", subject: string) {
    const result = await this.db.query<{
      user_id: string;
    }>(
      `select user_id
         from user_identities
        where provider = $1 and subject = $2
        limit 1`,
      [provider, subject],
    );

    const row = result.rows[0];
    if (!row) {
      return null;
    }

    return this.getUserById(row.user_id);
  }

  async linkUserIdentity(input: {
    email?: string | null;
    provider: "apple" | "google";
    subject: string;
    userId: string;
  }) {
    const result = await this.db.query<{
      created_at: string;
      email: string | null;
      id: string;
      provider: "apple" | "google";
      subject: string;
      updated_at: string;
      user_id: string;
    }>(
      `select id, user_id, provider, subject, email, created_at, updated_at
         from user_identities
        where provider = $1 and subject = $2
         limit 1`,
      [input.provider, input.subject],
    );

    const row = result.rows[0];
    if (row && row.user_id !== input.userId) {
      throw new Error("IDENTITY_ALREADY_LINKED");
    }

    const now = nowIso();
    const email = input.email?.trim().length ? input.email.toLowerCase() : null;
    const id = row?.id ?? `user_identity_${randomUUID()}`;

    if (row) {
      await this.db.query(
        `update user_identities
            set user_id = $2,
                email = $3,
                updated_at = $4
          where id = $1`,
        [id, input.userId, email, now],
      );
    } else {
      await this.db.query(
        `insert into user_identities (
          id, user_id, provider, subject, email, created_at, updated_at
        ) values ($1, $2, $3, $4, $5, $6, $7)`,
        [id, input.userId, input.provider, input.subject, email, now, now],
      );
    }

    return this.getUserByIdentity(input.provider, input.subject);
  }

  async deleteUserAccount(userId: string) {
    const ownedWorkspaceRows = await this.db.query<{ workspace_id: string }>(
      `select workspace_id from memberships where user_id = $1 and role = 'owner'`,
      [userId],
    );
    const ownedWorkspaceIds = ownedWorkspaceRows.rows.map((row) => row.workspace_id);
    const ownedWorkspacePlaceholders = ownedWorkspaceIds
      .map((_, index) => `$${index + 1}`)
      .join(", ");

    await this.db.query("begin");

    try {
      if (ownedWorkspaceIds.length > 0) {
        const workspaceParams = [...ownedWorkspaceIds];

        await this.db.query(
          `delete from notification_delivery_attempts where workspace_id in (${ownedWorkspacePlaceholders})`,
          workspaceParams,
        );
        await this.db.query(
          `delete from notification_deliveries where workspace_id in (${ownedWorkspacePlaceholders})`,
          workspaceParams,
        );
        await this.db.query(
          `delete from notifications where workspace_id in (${ownedWorkspacePlaceholders})`,
          workspaceParams,
        );
        await this.db.query(
          `delete from usage_entries where workspace_id in (${ownedWorkspacePlaceholders})`,
          workspaceParams,
        );
        await this.db.query(
          `delete from risk_events where workspace_id in (${ownedWorkspacePlaceholders})`,
          workspaceParams,
        );
        await this.db.query(
          `delete from provider_keys where workspace_id in (${ownedWorkspacePlaceholders})`,
          workspaceParams,
        );
        await this.db.query(
          `delete from workspace_billing_events where workspace_id in (${ownedWorkspacePlaceholders})`,
          workspaceParams,
        );
        await this.db.query(
          `delete from artifacts where workspace_id in (${ownedWorkspacePlaceholders})`,
          workspaceParams,
        );
        await this.db.query(
          `delete from events where workspace_id in (${ownedWorkspacePlaceholders})`,
          workspaceParams,
        );
        await this.db.query(
          `delete from jobs where workspace_id in (${ownedWorkspacePlaceholders})`,
          workspaceParams,
        );
        await this.db.query(
          `delete from messages
            where chat_session_id in (
              select id from chat_sessions where workspace_id in (${ownedWorkspacePlaceholders})
            )`,
          workspaceParams,
        );
        await this.db.query(
          `delete from chat_sessions where workspace_id in (${ownedWorkspacePlaceholders})`,
          workspaceParams,
        );
        await this.db.query(
          `delete from terminal_sessions where workspace_id in (${ownedWorkspacePlaceholders})`,
          workspaceParams,
        );
        await this.db.query(
          `delete from project_files
            where project_id in (
              select id from projects where workspace_id in (${ownedWorkspacePlaceholders})
            )`,
          workspaceParams,
        );
        await this.db.query(
          `delete from projects where workspace_id in (${ownedWorkspacePlaceholders})`,
          workspaceParams,
        );
        await this.db.query(
          `delete from memberships where workspace_id in (${ownedWorkspacePlaceholders})`,
          workspaceParams,
        );
        await this.db.query(
          `delete from workspaces where id in (${ownedWorkspacePlaceholders})`,
          workspaceParams,
        );
      }

      await this.db.query(`delete from notification_delivery_attempts where user_id = $1`, [userId]);
      await this.db.query(`delete from notification_deliveries where user_id = $1`, [userId]);
      await this.db.query(`delete from notifications where user_id = $1`, [userId]);
      await this.db.query(`delete from usage_entries where user_id = $1`, [userId]);
      await this.db.query(`delete from jobs where requested_by = $1`, [userId]);
      await this.db.query(`delete from risk_events where user_id = $1`, [userId]);
      await this.db.query(
        `update risk_events set acknowledged_by_user_id = null where acknowledged_by_user_id = $1`,
        [userId],
      );
      await this.db.query(
        `update risk_events set resolved_by_user_id = null where resolved_by_user_id = $1`,
        [userId],
      );
      await this.db.query(`delete from provider_keys where user_id = $1`, [userId]);
      await this.db.query(`delete from workspace_billing_events where user_id = $1`, [userId]);
      await this.db.query(`delete from memberships where user_id = $1`, [userId]);
      await this.db.query(`delete from notification_devices where user_id = $1`, [userId]);
      await this.db.query(`delete from sessions where user_id = $1`, [userId]);
      await this.db.query(`delete from user_identities where user_id = $1`, [userId]);
      await this.db.query(`delete from users where id = $1`, [userId]);

      await this.db.query("commit");
    } catch (error) {
      await this.db.query("rollback");
      throw error;
    }
  }

  async createSession(input: {
    userId: string;
    deviceId: string;
    refreshToken: string;
    expiresAt: string;
    ip?: string | null;
    userAgent?: string | null;
  }) {
    const now = nowIso();
    const session: SessionRecord = {
      id: `session_${randomUUID()}`,
      userId: input.userId,
      deviceId: input.deviceId,
      refreshTokenHash: hashToken(input.refreshToken),
      createdAt: now,
      expiresAt: input.expiresAt,
      lastSeenAt: now,
      revokedAt: null,
      stepUpUntil: null,
      lastIp: input.ip ?? null,
      lastUserAgent: input.userAgent ?? null,
      riskScore: 0,
    };

    await this.db.query(
      `insert into sessions (
        id, user_id, device_id, refresh_token_hash, created_at, expires_at, last_seen_at,
        revoked_at, step_up_until, last_ip, last_user_agent, risk_score
      ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        session.id,
        session.userId,
        session.deviceId,
        session.refreshTokenHash,
        session.createdAt,
        session.expiresAt,
        session.lastSeenAt,
        session.revokedAt,
        session.stepUpUntil,
        session.lastIp,
        session.lastUserAgent,
        session.riskScore,
      ],
    );

    return session;
  }

  async getSessionById(sessionId: string) {
    const result = await this.db.query<{
      id: string;
      user_id: string;
      device_id: string;
      refresh_token_hash: string;
      created_at: string;
      expires_at: string;
      last_seen_at: string;
      revoked_at: string | null;
      step_up_until: string | null;
      last_ip: string | null;
      last_user_agent: string | null;
      risk_score: number;
    }>(`select * from sessions where id = $1 limit 1`, [sessionId]);

    const row = result.rows[0];
    return row ? this.mapSession(row) : null;
  }

  async getSessionByRefreshToken(refreshToken: string) {
    const result = await this.db.query<{
      id: string;
      user_id: string;
      device_id: string;
      refresh_token_hash: string;
      created_at: string;
      expires_at: string;
      last_seen_at: string;
      revoked_at: string | null;
      step_up_until: string | null;
      last_ip: string | null;
      last_user_agent: string | null;
      risk_score: number;
    }>(`select * from sessions where refresh_token_hash = $1 limit 1`, [hashToken(refreshToken)]);

    const row = result.rows[0];
    return row ? this.mapSession(row) : null;
  }

  async rotateSessionRefreshToken(sessionId: string, refreshToken: string, expiresAt: string) {
    const now = nowIso();
    await this.db.query(
      `update sessions
         set refresh_token_hash = $2, expires_at = $3, last_seen_at = $4
       where id = $1`,
      [sessionId, hashToken(refreshToken), expiresAt, now],
    );
  }

  async markSessionStepUp(sessionId: string, stepUpUntil: string) {
    await this.db.query(`update sessions set step_up_until = $2 where id = $1`, [sessionId, stepUpUntil]);
  }

  async touchSession(sessionId: string, ip?: string | null, userAgent?: string | null) {
    await this.db.query(
      `update sessions
         set last_seen_at = $2, last_ip = $3, last_user_agent = $4
       where id = $1`,
      [sessionId, nowIso(), ip ?? null, userAgent ?? null],
    );
  }

  async revokeSession(sessionId: string) {
    await this.db.query(`update sessions set revoked_at = $2 where id = $1`, [sessionId, nowIso()]);
  }

  async listWorkspacesForUser(userId: string) {
    const result = await this.db.query<{
      id: string;
      name: string;
      status: WorkspaceStatus;
      plan_id: Workspace["planId"];
      billing_status: Workspace["billingStatus"];
      daily_budget_cents: number;
      daily_token_limit: number;
      managed_credit_balance_cents: number;
      low_credit_warning_cents: number;
      created_at: string;
    }>(
      `select w.*
         from workspaces w
         inner join memberships m on m.workspace_id = w.id
        where m.user_id = $1
        order by w.created_at asc`,
      [userId],
    );

    return result.rows.map((row) => this.mapWorkspace(row));
  }

  async createWorkspace(input: CreateWorkspaceInput) {
    const createdAt = nowIso();
    const defaults = getWorkspaceDefaults(input.planId);
    const workspace: Workspace = {
      id: `workspace_${randomUUID()}`,
      name: input.name,
      status: "active",
      planId: defaults.planId,
      billingStatus: input.billingStatus ?? defaults.billingStatus,
      dailyBudgetCents: input.dailyBudgetCents ?? defaults.dailyBudgetCents,
      dailyTokenLimit: input.dailyTokenLimit ?? defaults.dailyTokenLimit,
      managedCreditBalanceCents: input.managedCreditBalanceCents ?? defaults.managedCreditBalanceCents,
      lowCreditWarningCents: input.lowCreditWarningCents ?? defaults.lowCreditWarningCents,
      createdAt,
    };

    await this.db.query(
      `insert into workspaces (
         id, name, status, plan_id, billing_status, daily_budget_cents, daily_token_limit,
         managed_credit_balance_cents, low_credit_warning_cents, created_at
       )
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        workspace.id,
        workspace.name,
        workspace.status,
        workspace.planId,
        workspace.billingStatus,
        workspace.dailyBudgetCents,
        workspace.dailyTokenLimit,
        workspace.managedCreditBalanceCents,
        workspace.lowCreditWarningCents,
        workspace.createdAt,
      ],
    );

    await this.db.query(
      `insert into memberships (id, workspace_id, user_id, role, created_at)
       values ($1, $2, $3, $4, $5)`,
      [`membership_${randomUUID()}`, workspace.id, input.ownerUserId, "owner", createdAt],
    );

    return workspace;
  }

  async getWorkspaceById(workspaceId: string) {
    const result = await this.db.query<{
      id: string;
      name: string;
      status: WorkspaceStatus;
      plan_id: Workspace["planId"];
      billing_status: Workspace["billingStatus"];
      daily_budget_cents: number;
      daily_token_limit: number;
      managed_credit_balance_cents: number;
      low_credit_warning_cents: number;
      created_at: string;
    }>(`select * from workspaces where id = $1 limit 1`, [workspaceId]);

    const row = result.rows[0];
    return row ? this.mapWorkspace(row) : null;
  }

  async getMembership(userId: string, workspaceId: string) {
    const result = await this.db.query<{ role: Role }>(
      `select role from memberships where user_id = $1 and workspace_id = $2 limit 1`,
      [userId, workspaceId],
    );

    return result.rows[0]?.role ?? null;
  }

  async suspendWorkspace(workspaceId: string) {
    await this.db.query(`update workspaces set status = 'suspended' where id = $1`, [workspaceId]);
  }

  async activateWorkspace(workspaceId: string) {
    await this.db.query(`update workspaces set status = 'active' where id = $1`, [workspaceId]);
  }

  async updateWorkspaceLimits(
    workspaceId: string,
    input: {
      billingStatus?: Workspace["billingStatus"];
      dailyBudgetCents?: number;
      dailyTokenLimit?: number;
      lowCreditWarningCents?: number;
      managedCreditBalanceCents?: number;
      planId?: Workspace["planId"];
    },
  ) {
    const existing = await this.getWorkspaceById(workspaceId);
    if (!existing) {
      return null;
    }

    await this.db.query(
      `update workspaces
         set plan_id = $2,
             billing_status = $3,
             daily_budget_cents = $4,
             daily_token_limit = $5,
             managed_credit_balance_cents = $6,
             low_credit_warning_cents = $7
       where id = $1`,
      [
        workspaceId,
        input.planId ?? existing.planId,
        input.billingStatus ?? existing.billingStatus,
        input.dailyBudgetCents ?? existing.dailyBudgetCents,
        input.dailyTokenLimit ?? existing.dailyTokenLimit,
        input.managedCreditBalanceCents ?? existing.managedCreditBalanceCents,
        input.lowCreditWarningCents ?? existing.lowCreditWarningCents,
      ],
    );

    return this.getWorkspaceById(workspaceId);
  }

  async listProjects(workspaceId: string) {
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      name: string;
      type: Project["type"];
      preview_url: string | null;
      created_at: string;
    }>(`select * from projects where workspace_id = $1 order by created_at asc`, [workspaceId]);

    return result.rows.map((row) => this.mapProject(row));
  }

  async getProject(projectId: string) {
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      name: string;
      type: Project["type"];
      preview_url: string | null;
      created_at: string;
    }>(`select * from projects where id = $1 limit 1`, [projectId]);
    const row = result.rows[0];
    return row ? this.mapProject(row) : null;
  }

  async createProject(input: CreateProjectInput) {
    const project: Project = {
      id: `project_${randomUUID()}`,
      workspaceId: input.workspaceId,
      name: input.name,
      type: input.type,
      previewUrl: input.previewUrl ?? null,
      createdAt: nowIso(),
    };

    await this.db.query(
      `insert into projects (id, workspace_id, name, type, preview_url, created_at)
       values ($1, $2, $3, $4, $5, $6)`,
      [project.id, project.workspaceId, project.name, project.type, project.previewUrl, project.createdAt],
    );

    return project;
  }

  async updateProjectPreview(projectId: string, previewUrl: string | null) {
    await this.db.query(`update projects set preview_url = $2 where id = $1`, [projectId, previewUrl]);
  }

  async listProjectFiles(projectId: string) {
    const result = await this.db.query<{
      id: string;
      project_id: string;
      path: string;
      content: string;
      updated_at: string;
    }>(`select * from project_files where project_id = $1 order by path asc`, [projectId]);

    return result.rows.map((row) => ({
      id: row.id,
      projectId: row.project_id,
      path: row.path,
      content: row.content,
      updatedAt: row.updated_at,
    }));
  }

  async listProjectFileSummaries(projectId: string) {
    const result = await this.db.query<{
      id: string;
      project_id: string;
      path: string;
      updated_at: string;
    }>(`select id, project_id, path, updated_at from project_files where project_id = $1 order by path asc`, [projectId]);

    return result.rows.map((row) => ({
      id: row.id,
      projectId: row.project_id,
      path: row.path,
      updatedAt: row.updated_at,
    }));
  }

  async getProjectFile(projectId: string, path: string) {
    const result = await this.db.query<{
      id: string;
      project_id: string;
      path: string;
      content: string;
      updated_at: string;
    }>(`select * from project_files where project_id = $1 and path = $2 limit 1`, [projectId, path]);

    const row = result.rows[0];
    if (!row) {
      return null;
    }

    return {
      id: row.id,
      projectId: row.project_id,
      path: row.path,
      content: row.content,
      updatedAt: row.updated_at,
    } satisfies ProjectFile;
  }

  async upsertProjectFile(projectId: string, path: string, content: string) {
    const existing = await this.db.query<{ id: string }>(
      `select id from project_files where project_id = $1 and path = $2 limit 1`,
      [projectId, path],
    );
    const updatedAt = nowIso();
    const id = existing.rows[0]?.id ?? `file_${randomUUID()}`;
    if (existing.rows[0]) {
      await this.db.query(
        `update project_files set content = $3, updated_at = $4 where id = $1 and project_id = $2`,
        [id, projectId, content, updatedAt],
      );
    } else {
      await this.db.query(
        `insert into project_files (id, project_id, path, content, updated_at)
         values ($1, $2, $3, $4, $5)`,
        [id, projectId, path, content, updatedAt],
      );
    }

    return {
      id,
      projectId,
      path,
      content,
      updatedAt,
    } satisfies ProjectFile;
  }

  async createChatSession(input: CreateChatSessionInput) {
    const createdAt = nowIso();
    const session: ChatSession = {
      id: `chat_${randomUUID()}`,
      workspaceId: input.workspaceId,
      projectId: input.projectId ?? null,
      title: input.title,
      providerId: input.providerId,
      modelId: input.modelId,
      conversationMode: input.conversationMode ?? "planning",
      createdAt,
      updatedAt: createdAt,
    };

    await this.db.query(
      `insert into chat_sessions (
        id, workspace_id, project_id, title, provider_id, model_id, conversation_mode, created_at, updated_at
      )
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        session.id,
        session.workspaceId,
        session.projectId,
        session.title,
        session.providerId,
        session.modelId,
        session.conversationMode,
        session.createdAt,
        session.updatedAt,
      ],
    );

    return session;
  }

  async updateChatSession(chatSessionId: string, input: UpdateChatSessionInput) {
    const existing = await this.getChatSession(chatSessionId);
    if (!existing) {
      return null;
    }

    const updatedAt = nowIso();
    const session: ChatSession = {
      ...existing,
      projectId: input.projectId === undefined ? existing.projectId : input.projectId,
      title: input.title ?? existing.title,
      providerId: input.providerId ?? existing.providerId,
      modelId: input.modelId ?? existing.modelId,
      conversationMode: input.conversationMode ?? existing.conversationMode,
      updatedAt,
    };

    await this.db.query(
      `update chat_sessions
         set project_id = $2,
             title = $3,
             provider_id = $4,
             model_id = $5,
             conversation_mode = $6,
             updated_at = $7
       where id = $1`,
      [
        chatSessionId,
        session.projectId,
        session.title,
        session.providerId,
        session.modelId,
        session.conversationMode,
        session.updatedAt,
      ],
    );

    return session;
  }

  async getChatSession(chatSessionId: string) {
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      project_id: string | null;
      title: string;
      provider_id: ProviderId;
      model_id: string;
      conversation_mode: ConversationMode;
      created_at: string;
      updated_at: string;
    }>(`select * from chat_sessions where id = $1 limit 1`, [chatSessionId]);
    const row = result.rows[0];
    return row ? this.mapChatSession(row) : null;
  }

  async listChatSessions(workspaceId: string) {
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      project_id: string | null;
      title: string;
      provider_id: ProviderId;
      model_id: string;
      conversation_mode: ConversationMode;
      created_at: string;
      updated_at: string;
    }>(`select * from chat_sessions where workspace_id = $1 order by updated_at desc`, [workspaceId]);

    return result.rows.map((row) => this.mapChatSession(row));
  }

  async createTerminalSession(input: CreateTerminalSessionInput) {
    const createdAt = nowIso();
    const session: TerminalSession = {
      id: `terminal_${randomUUID()}`,
      workspaceId: input.workspaceId,
      projectId: input.projectId ?? null,
      title: input.title,
      status: "idle",
      createdAt,
      updatedAt: createdAt,
      lastCommandAt: null,
      currentJobId: null,
    };

    await this.db.query(
      `insert into terminal_sessions (
        id, workspace_id, project_id, title, status, created_at, updated_at, last_command_at, current_job_id
      ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        session.id,
        session.workspaceId,
        session.projectId,
        session.title,
        session.status,
        session.createdAt,
        session.updatedAt,
        session.lastCommandAt,
        session.currentJobId,
      ],
    );

    return session;
  }

  async getTerminalSession(terminalSessionId: string) {
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      project_id: string | null;
      title: string;
      status: TerminalSessionStatus;
      created_at: string;
      updated_at: string;
      last_command_at: string | null;
      current_job_id: string | null;
    }>(`select * from terminal_sessions where id = $1 limit 1`, [terminalSessionId]);
    const row = result.rows[0];
    return row ? this.mapTerminalSession(row) : null;
  }

  async listTerminalSessions(workspaceId: string, options?: { includeArchived?: boolean; limit?: number }) {
    const includeArchived = Boolean(options?.includeArchived);
    const limit = typeof options?.limit === "number" ? Math.max(1, Math.min(options.limit, 100)) : 50;
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      project_id: string | null;
      title: string;
      status: TerminalSessionStatus;
      created_at: string;
      updated_at: string;
      last_command_at: string | null;
      current_job_id: string | null;
    }>(
      includeArchived
        ? `select * from terminal_sessions where workspace_id = $1 order by updated_at desc limit $2`
        : `select * from terminal_sessions where workspace_id = $1 and status <> 'archived' order by updated_at desc limit $2`,
      [workspaceId, limit],
    );

    return result.rows.map((row) => this.mapTerminalSession(row));
  }

  async updateTerminalSession(terminalSessionId: string, input: UpdateTerminalSessionInput) {
    const current = await this.getTerminalSession(terminalSessionId);
    if (!current) {
      return null;
    }

    const nextUpdatedAt = input.updatedAt ?? nowIso();
    await this.db.query(
      `update terminal_sessions
          set project_id = $2,
              title = $3,
              status = $4,
              updated_at = $5,
              last_command_at = $6,
              current_job_id = $7
        where id = $1`,
      [
        terminalSessionId,
        input.projectId !== undefined ? input.projectId : current.projectId,
        input.title ?? current.title,
        input.status ?? current.status,
        nextUpdatedAt,
        input.lastCommandAt !== undefined ? input.lastCommandAt : current.lastCommandAt,
        input.currentJobId !== undefined ? input.currentJobId : current.currentJobId,
      ],
    );

    return this.getTerminalSession(terminalSessionId);
  }

  async updateTerminalSessionIfCurrentJobMatches(
    terminalSessionId: string,
    expectedCurrentJobId: string | null,
    input: UpdateTerminalSessionInput,
  ) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const current = await this.getTerminalSession(terminalSessionId);
      if (!current || current.currentJobId !== expectedCurrentJobId) {
        return null;
      }

      const nextUpdatedAt = input.updatedAt ?? nowIso();
      const updated = await this.db.query<{ id: string }>(
        `update terminal_sessions
            set project_id = $3,
                title = $4,
                status = $5,
                updated_at = $6,
                last_command_at = $7,
                current_job_id = $8
          where id = $1
            and current_job_id is not distinct from $2
            and updated_at = $9
        returning id`,
        [
          terminalSessionId,
          expectedCurrentJobId,
          input.projectId !== undefined ? input.projectId : current.projectId,
          input.title ?? current.title,
          input.status ?? current.status,
          nextUpdatedAt,
          input.lastCommandAt !== undefined ? input.lastCommandAt : current.lastCommandAt,
          input.currentJobId !== undefined ? input.currentJobId : current.currentJobId,
          current.updatedAt,
        ],
      );

      if (updated.rows[0]?.id) {
        return this.getTerminalSession(terminalSessionId);
      }
    }

    return null;
  }

  async reserveTerminalSessionCommand(input: {
    currentJobId: string;
    lastCommandAt: string;
    projectId: string | null;
    terminalSessionId: string;
  }) {
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      project_id: string | null;
      title: string;
      status: TerminalSessionStatus;
      created_at: string;
      updated_at: string;
      last_command_at: string | null;
      current_job_id: string | null;
    }>(
      `update terminal_sessions
          set current_job_id = $2,
              last_command_at = $3,
              project_id = $4,
              status = 'running',
              updated_at = $3
        where id = $1
          and status <> 'archived'
          and (
            current_job_id is null
            or not exists (
              select 1
                from jobs
               where jobs.id = terminal_sessions.current_job_id
                 and jobs.status in ('queued', 'running', 'canceling', 'awaiting_input')
            )
          )
      returning *`,
      [input.terminalSessionId, input.currentJobId, input.lastCommandAt, input.projectId],
    );

    const row = result.rows[0];
    return row ? this.mapTerminalSession(row) : null;
  }

  async listJobsByTerminalSession(terminalSessionId: string, limit = 40) {
    const boundedLimit = Math.max(1, Math.min(limit, 100));
    const result = await this.db.query<JobRow>(
      `select *
         from jobs
        where terminal_session_id = $1
        order by created_at desc
        limit $2`,
      [terminalSessionId, boundedLimit],
    );

    return result.rows.map((row) => this.mapJob(row));
  }

  async listChatMessages(chatSessionId: string) {
    const result = await this.db.query<{
      id: string;
      chat_session_id: string;
      role: ChatMessage["role"];
      content: string;
      metadata: unknown;
      created_at: string;
    }>(`select * from messages where chat_session_id = $1 order by created_at asc`, [chatSessionId]);

    return result.rows.map((row) => ({
      id: row.id,
      chatSessionId: row.chat_session_id,
      role: row.role,
      content: row.content,
      metadata: parseJson(row.metadata, {}),
      createdAt: row.created_at,
    }));
  }

  async listRecentChatMessages(chatSessionId: string, limit = 14) {
    const boundedLimit = Math.max(1, Math.min(limit, 100));
    const result = await this.db.query<{
      id: string;
      chat_session_id: string;
      role: ChatMessage["role"];
      content: string;
      metadata: unknown;
      created_at: string;
    }>(
      `select *
         from (
           select *
             from messages
            where chat_session_id = $1
            order by created_at desc
            limit $2
         ) as recent_messages
        order by created_at asc`,
      [chatSessionId, boundedLimit],
    );

    return result.rows.map((row) => ({
      id: row.id,
      chatSessionId: row.chat_session_id,
      role: row.role,
      content: row.content,
      metadata: parseJson(row.metadata, {}),
      createdAt: row.created_at,
    }));
  }

  async countChatMessages(chatSessionId: string) {
    const result = await this.db.query<{ count: string }>(
      `select count(*)::int as count from messages where chat_session_id = $1`,
      [chatSessionId],
    );

    return Number(result.rows[0]?.count ?? 0);
  }

  async createMessage(
    chatSessionId: string,
    role: ChatMessage["role"],
    content: string,
    metadata: JsonRecord = {},
  ) {
    const message: ChatMessage = {
      id: `message_${randomUUID()}`,
      chatSessionId,
      role,
      content,
      metadata,
      createdAt: nowIso(),
    };

    await this.db.query(
      `insert into messages (id, chat_session_id, role, content, metadata, created_at)
       values ($1, $2, $3, $4, $5::jsonb, $6)`,
      [message.id, message.chatSessionId, message.role, message.content, stringifyJson(message.metadata), message.createdAt],
    );

    await this.db.query(`update chat_sessions set updated_at = $2 where id = $1`, [chatSessionId, message.createdAt]);

    return message;
  }

  async createJob(input: CreateJobInput) {
    const timestamp = nowIso();
    const job: Job = {
      id: input.id ?? `job_${randomUUID()}`,
      workspaceId: input.workspaceId,
      projectId: input.projectId ?? null,
      chatSessionId: input.chatSessionId ?? null,
      terminalSessionId: input.terminalSessionId ?? null,
      type: input.type,
      status: "queued",
      approvalState: input.approvalState ?? "not_required",
      command: input.command ?? null,
      providerId: input.providerId ?? null,
      modelId: input.modelId ?? null,
      requestedBy: input.requestedBy,
      createdAt: timestamp,
      updatedAt: timestamp,
      startedAt: null,
      finishedAt: null,
      leaseOwner: null,
      leaseExpiresAt: null,
      lastHeartbeatAt: null,
      attemptCount: 0,
      errorCode: null,
      errorMessage: null,
      payload: input.payload ?? {},
    };

    await this.db.query(
      `insert into jobs (
        id, workspace_id, project_id, chat_session_id, terminal_session_id, type, status, approval_state,
        command, provider_id, model_id, requested_by, idempotency_key, payload,
        created_at, updated_at, started_at, finished_at, lease_owner, lease_expires_at,
        last_heartbeat_at, attempt_count, error_code, error_message
      ) values (
        $1, $2, $3, $4, $5, $6, $7, $8,
        $9, $10, $11, $12, $13, $14::jsonb,
        $15, $16, $17, $18, $19, $20,
        $21, $22, $23, $24
      )`,
      [
        job.id,
        job.workspaceId,
        job.projectId,
        job.chatSessionId,
        job.terminalSessionId,
        job.type,
        job.status,
        job.approvalState,
        job.command,
        job.providerId,
        job.modelId,
        job.requestedBy,
        input.idempotencyKey,
        stringifyJson(job.payload),
        job.createdAt,
        job.updatedAt,
        job.startedAt,
        job.finishedAt,
        job.leaseOwner,
        job.leaseExpiresAt,
        job.lastHeartbeatAt,
        job.attemptCount,
        job.errorCode,
        job.errorMessage,
      ],
    );

    return job;
  }

  async findJobByIdempotency(workspaceId: string, idempotencyKey: string) {
    const result = await this.db.query<JobRow>(
      `select * from jobs where workspace_id = $1 and idempotency_key = $2 order by created_at desc limit 1`,
      [workspaceId, idempotencyKey],
    );

    const row = result.rows[0];
    return row ? this.mapJob(row) : null;
  }

  async getJob(jobId: string) {
    const result = await this.db.query<JobRow>(`select * from jobs where id = $1 limit 1`, [jobId]);
    const row = result.rows[0];
    return row ? this.mapJob(row) : null;
  }

  async listJobs(workspaceId: string) {
    const result = await this.db.query<JobRow>(
      `select * from jobs where workspace_id = $1 order by created_at desc limit 100`,
      [workspaceId],
    );

    return result.rows.map((row) => this.mapJob(row));
  }

  async countActiveJobs(workspaceId: string) {
    const result = await this.db.query<{ count: number }>(
      `select count(*)::int as count
         from jobs
        where workspace_id = $1 and status in ('queued', 'running', 'canceling', 'awaiting_input')`,
      [workspaceId],
    );
    return result.rows[0]?.count ?? 0;
  }

  async countRecentMatchingMessages(workspaceId: string, content: string, withinMinutes = 30) {
    const since = new Date(Date.now() - withinMinutes * 60_000).toISOString();
    const result = await this.db.query<{ count: number }>(
      `select count(*)::int as count
         from messages m
         inner join chat_sessions c on c.id = m.chat_session_id
        where c.workspace_id = $1 and m.role = 'user' and m.content = $2 and m.created_at >= $3`,
      [workspaceId, content, since],
    );
    return result.rows[0]?.count ?? 0;
  }

  async claimNextRunnableJob(
    leaseOwner: string,
    leaseDurationMs: number,
  ): Promise<ClaimNextRunnableJobResult | null> {
    const startedAt = nowIso();
    const leaseExpiresAt = new Date(Date.now() + Math.max(leaseDurationMs, 1_000)).toISOString();
    const claimed = await this.db.query<{ claimed_from_status: JobStatus; id: string }>(
      `with candidate as (
         select id, status as claimed_from_status
           from jobs
          where status = 'queued'
             or (
               status in ('running', 'canceling')
               and lease_expires_at is not null
               and lease_expires_at <= $1
               and coalesce(payload->'remoteExecution'->>'adapterKind', '') = 'managed_vendor'
               and coalesce(payload->'remoteExecution'->>'acceptedAt', '') <> ''
               and coalesce(payload->'remoteExecution'->>'executionId', '') <> ''
             )
          order by case when status = 'queued' then 0 else 1 end asc,
                   created_at asc
          limit 1
       )
       update jobs
          set status = case
                when candidate.claimed_from_status = 'canceling'
                  or coalesce(jobs.payload->>'cancelRequestedAt', jobs.payload->'remoteExecution'->>'cancelRequestedAt', '') <> ''
                  then 'canceling'
                else 'running'
              end,
              started_at = case
                when candidate.claimed_from_status = 'queued' then coalesce(jobs.started_at, $1)
                else jobs.started_at
              end,
              updated_at = $1,
              lease_owner = $2,
              lease_expires_at = $3,
              last_heartbeat_at = $1,
              attempt_count = jobs.attempt_count + 1
         from candidate
        where jobs.id = candidate.id
      returning jobs.id, candidate.claimed_from_status`,
      [startedAt, leaseOwner, leaseExpiresAt],
    );
    const claimedRow = claimed.rows[0];
    if (!claimedRow?.id) {
      return null;
    }

    const job = await this.getJob(claimedRow.id);
    if (!job) {
      return null;
    }

    return {
      claimedFromStatus: claimedRow.claimed_from_status,
      job,
    };
  }

  async renewJobLease(jobId: string, leaseOwner: string, expectedAttemptCount: number, leaseDurationMs: number) {
    const leaseExpiresAt = new Date(Date.now() + Math.max(leaseDurationMs, 1_000)).toISOString();
    const lastHeartbeatAt = nowIso();
    const renewed = await this.db.query<{ id: string }>(
      `update jobs
          set lease_expires_at = $3,
              last_heartbeat_at = $4
        where id = $1
          and status in ('running', 'canceling')
          and finished_at is null
          and lease_owner = $2
          and attempt_count = $5
      returning id`,
      [jobId, leaseOwner, leaseExpiresAt, lastHeartbeatAt, expectedAttemptCount],
    );

    return Boolean(renewed.rows[0]?.id);
  }

  async updateClaimedJob(
    jobId: string,
    leaseOwner: string,
    expectedAttemptCount: number,
    input: UpdateJobInput,
  ) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const existing = await this.getJob(jobId);
      if (
        !existing ||
        existing.finishedAt ||
        existing.leaseOwner !== leaseOwner ||
        existing.attemptCount !== expectedAttemptCount
      ) {
        return null;
      }

      const payload = mergeJobPayload(existing.payload, input.payload);
      const nextStatus = pickUpdateValue(input, "status", existing.status) as JobStatus;
      const nextApprovalState = pickUpdateValue(input, "approvalState", existing.approvalState) as ApprovalState;
      const nextStartedAt = pickUpdateValue(input, "startedAt", existing.startedAt);
      const nextFinishedAt = pickUpdateValue(input, "finishedAt", existing.finishedAt);
      const nextLeaseOwner = pickUpdateValue(input, "leaseOwner", existing.leaseOwner);
      const nextLeaseExpiresAt = pickUpdateValue(input, "leaseExpiresAt", existing.leaseExpiresAt);
      const nextLastHeartbeatAt = pickUpdateValue(input, "lastHeartbeatAt", existing.lastHeartbeatAt);
      const nextAttemptCount = pickUpdateValue(input, "attemptCount", existing.attemptCount);
      const nextErrorCode = pickUpdateValue(input, "errorCode", existing.errorCode);
      const nextErrorMessage = pickUpdateValue(input, "errorMessage", existing.errorMessage);
      const shouldClearLease = isTerminalJobStatus(nextStatus);

      const updated = await this.db.query<{ id: string }>(
        `update jobs
            set status = $2,
                approval_state = $3,
                started_at = $4,
                finished_at = $5,
                lease_owner = case when $15 then null else $6 end,
                lease_expires_at = case when $15 then null else $7 end,
                last_heartbeat_at = case when $15 then null else $8 end,
                attempt_count = $9,
                error_code = $10,
                error_message = $11,
                payload = $12::jsonb,
                updated_at = $13
          where id = $1
            and lease_owner = $14
            and attempt_count = $16
            and finished_at is null
            and updated_at = $17
        returning id`,
        [
          jobId,
          nextStatus,
          nextApprovalState,
          nextStartedAt,
          nextFinishedAt,
          nextLeaseOwner,
          nextLeaseExpiresAt,
          nextLastHeartbeatAt,
          nextAttemptCount,
          nextErrorCode,
          nextErrorMessage,
          stringifyJson(payload),
          nowIso(),
          leaseOwner,
          shouldClearLease,
          expectedAttemptCount,
          existing.updatedAt,
        ],
      );

      if (updated.rows[0]?.id) {
        return this.getJob(jobId);
      }
    }

    return null;
  }

  async patchJobRemoteExecution(
    jobId: string,
    leaseOwner: string,
    expectedAttemptCount: number,
    update: RemoteExecutionJournalUpdate,
    fallbackCancelRequestedAt: string | null,
  ) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const existing = await this.getJob(jobId);
      if (
        !existing ||
        existing.finishedAt ||
        existing.leaseOwner !== leaseOwner ||
        existing.attemptCount !== expectedAttemptCount
      ) {
        return null;
      }

      const control = getJobControlPayload(existing.payload);
      const nextRemote = mergeRemoteExecutionJournal(control.remoteExecution, update, fallbackCancelRequestedAt);
      const nextPayload = mergeJobPayload(existing.payload, {
        cancelRequestedAt:
          control.cancelRequestedAt ?? nextRemote.cancelRequestedAt ?? fallbackCancelRequestedAt ?? null,
        remoteExecution: nextRemote,
      });
      const updated = await this.db.query<{ id: string }>(
        `update jobs
            set payload = $2::jsonb,
                updated_at = $3
          where id = $1
            and lease_owner = $4
            and attempt_count = $5
            and finished_at is null
            and updated_at = $6
        returning id`,
        [jobId, stringifyJson(nextPayload), nowIso(), leaseOwner, expectedAttemptCount, existing.updatedAt],
      );

      if (updated.rows[0]?.id) {
        return this.getJob(jobId);
      }
    }

    return null;
  }

  async updateJob(jobId: string, input: UpdateJobInput) {
    const existing = await this.getJob(jobId);
    if (!existing) {
      return null;
    }

    const payload = mergeJobPayload(existing.payload, input.payload);
    const nextStatus = pickUpdateValue(input, "status", existing.status) as JobStatus;
    const nextApprovalState = pickUpdateValue(input, "approvalState", existing.approvalState) as ApprovalState;
    const nextStartedAt = pickUpdateValue(input, "startedAt", existing.startedAt);
    const nextFinishedAt = pickUpdateValue(input, "finishedAt", existing.finishedAt);
    const nextLeaseOwner = pickUpdateValue(input, "leaseOwner", existing.leaseOwner);
    const nextLeaseExpiresAt = pickUpdateValue(input, "leaseExpiresAt", existing.leaseExpiresAt);
    const nextLastHeartbeatAt = pickUpdateValue(input, "lastHeartbeatAt", existing.lastHeartbeatAt);
    const nextAttemptCount = pickUpdateValue(input, "attemptCount", existing.attemptCount);
    const nextErrorCode = pickUpdateValue(input, "errorCode", existing.errorCode);
    const nextErrorMessage = pickUpdateValue(input, "errorMessage", existing.errorMessage);
    const shouldClearLease = isTerminalJobStatus(nextStatus);

    await this.db.query(
      `update jobs
         set status = $2,
             approval_state = $3,
             started_at = $4,
             finished_at = $5,
             lease_owner = case when $14 then null else $6 end,
             lease_expires_at = case when $14 then null else $7 end,
             last_heartbeat_at = case when $14 then null else $8 end,
             attempt_count = $9,
             error_code = $10,
             error_message = $11,
             payload = $12::jsonb,
             updated_at = $13
       where id = $1`,
      [
        jobId,
        nextStatus,
        nextApprovalState,
        nextStartedAt,
        nextFinishedAt,
        nextLeaseOwner,
        nextLeaseExpiresAt,
        nextLastHeartbeatAt,
        nextAttemptCount,
        nextErrorCode,
        nextErrorMessage,
        stringifyJson(payload),
        nowIso(),
        shouldClearLease,
      ],
    );

    return this.getJob(jobId);
  }

  async appendEvent(input: AppendEventInput) {
    const maxAttempts = 32;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const seqResult = await this.db.query<{ seq: number }>(
        `select coalesce(max(seq), -1)::int + 1 as seq
           from events
          where entity_type = $1 and entity_id = $2`,
        [input.entityType, input.entityId],
      );
      const seq = seqResult.rows[0]?.seq ?? 0;
      const event: StreamEvent = {
        id: `event_${randomUUID()}`,
        workspaceId: input.workspaceId,
        entityType: input.entityType,
        entityId: input.entityId,
        seq,
        eventType: input.eventType,
        createdAt: nowIso(),
        auditContext: input.auditContext ?? emptyAuditContext(),
        payload: input.payload ?? {},
      };

      try {
        await this.db.query(
          `insert into events (id, workspace_id, entity_type, entity_id, seq, event_type, audit_context, payload, created_at)
           values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)`,
          [
            event.id,
            event.workspaceId,
            event.entityType,
            event.entityId,
            event.seq,
            event.eventType,
            stringifyJson(event.auditContext),
            stringifyJson(event.payload),
            event.createdAt,
          ],
        );

        return event;
      } catch (error) {
        if (!isUniqueConstraintError(error) || attempt === maxAttempts - 1) {
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }

    throw new Error("Event append exhausted retry budget.");
  }

  async listEvents(entityType: StreamEvent["entityType"], entityId: string, afterSeq = -1) {
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      entity_type: StreamEvent["entityType"];
      entity_id: string;
      seq: number;
      event_type: StreamEvent["eventType"];
      audit_context: unknown;
      payload: unknown;
      created_at: string;
    }>(
      `select *
         from events
        where entity_type = $1 and entity_id = $2 and seq > $3
        order by seq asc
        limit 200`,
      [entityType, entityId, afterSeq],
    );

    return result.rows.map((row) => ({
      id: row.id,
      workspaceId: row.workspace_id,
      entityType: row.entity_type,
      entityId: row.entity_id,
      seq: row.seq,
      eventType: row.event_type,
      createdAt: row.created_at,
      auditContext: parseJson(row.audit_context, emptyAuditContext()),
      payload: parseJson(row.payload, {}),
    }));
  }

  async listWorkspaceEvents(workspaceId: string, options: ListWorkspaceEventsOptions = {}) {
    const limit =
      typeof options.limit === "number" && Number.isInteger(options.limit) && options.limit > 0
        ? Math.min(options.limit, 200)
        : 50;

    const clauses = ["workspace_id = $1"];
    const params: unknown[] = [workspaceId];

    const addAuditFilter = (jsonKey: string, value: string | null | undefined) => {
      if (!value) {
        return;
      }
      params.push(value);
      clauses.push(`audit_context->>'${jsonKey}' = $${params.length}`);
    };

    if (options.cursor) {
      params.push(options.cursor);
      clauses.push(`created_at < $${params.length}`);
    }

    if (options.entityType) {
      params.push(options.entityType);
      clauses.push(`entity_type = $${params.length}`);
    }

    if (options.eventType) {
      params.push(options.eventType);
      clauses.push(`event_type = $${params.length}`);
    }

    addAuditFilter("requestId", options.requestId);
    addAuditFilter("correlationId", options.correlationId);
    addAuditFilter("projectId", options.projectId);
    addAuditFilter("jobId", options.jobId);
    addAuditFilter("chatSessionId", options.chatSessionId);
    addAuditFilter("terminalSessionId", options.terminalSessionId);

    params.push(limit);
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      entity_type: StreamEvent["entityType"];
      entity_id: string;
      seq: number;
      event_type: StreamEvent["eventType"];
      audit_context: unknown;
      payload: unknown;
      created_at: string;
    }>(
      `select *
         from events
        where ${clauses.join(" and ")}
        order by created_at desc
        limit $${params.length}`,
      params,
    );

    return result.rows.map((row) => ({
      id: row.id,
      workspaceId: row.workspace_id,
      entityType: row.entity_type,
      entityId: row.entity_id,
      seq: row.seq,
      eventType: row.event_type,
      createdAt: row.created_at,
      auditContext: parseJson(row.audit_context, emptyAuditContext()),
      payload: parseJson(row.payload, {}),
    }));
  }

  async createUsageEntry(input: CreateUsageEntryInput) {
    const entry: UsageLedgerEntry = {
      id: `usage_${randomUUID()}`,
      workspaceId: input.workspaceId,
      userId: input.userId,
      jobId: input.jobId ?? null,
      providerId: input.providerId ?? null,
      modelId: input.modelId ?? null,
      category: input.category,
      estimateTokens: input.estimateTokens ?? 0,
      actualTokens: input.actualTokens ?? 0,
      estimateCostCents: input.estimateCostCents ?? 0,
      actualCostCents: input.actualCostCents ?? 0,
      status: input.status ?? "estimated",
      metadata: input.metadata ?? {},
      createdAt: nowIso(),
    };

    await this.db.query(
      `insert into usage_entries (
        id, workspace_id, user_id, job_id, provider_id, model_id, category,
        estimate_tokens, actual_tokens, estimate_cost_cents, actual_cost_cents, status, metadata, created_at
      ) values (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11, $12, $13::jsonb, $14
      )`,
      [
        entry.id,
        entry.workspaceId,
        entry.userId,
        entry.jobId,
        entry.providerId,
        entry.modelId,
        entry.category,
        entry.estimateTokens,
        entry.actualTokens,
        entry.estimateCostCents,
        entry.actualCostCents,
        entry.status,
        stringifyJson(entry.metadata),
        entry.createdAt,
      ],
    );

    return entry;
  }

  async attachUsageEntryToJob(usageId: string, jobId: string | null) {
    await this.db.query(
      `update usage_entries
         set job_id = $2
       where id = $1`,
      [usageId, jobId],
    );
  }

  async settleUsageEntry(
    usageId: string,
    actualTokens: number,
    actualCostCents: number,
    status: UsageStatus = "settled",
    metadata: JsonRecord = {},
  ) {
    const existing = await this.db.query<{
      actual_cost_cents: number;
      actual_tokens: number;
      metadata: unknown;
      status: UsageStatus;
    }>(
      `select actual_tokens, actual_cost_cents, metadata, status from usage_entries where id = $1 limit 1`,
      [usageId],
    );
    const currentRow = existing.rows[0];
    if (!currentRow) {
      return;
    }
    const currentMetadata = parseJson(currentRow.metadata, {});
    const nextMetadata = stringifyJson({ ...currentMetadata, ...metadata });

    if (currentRow.status !== "estimated") {
      if (currentRow.status === status) {
        await this.db.query(
          `update usage_entries
             set metadata = $2::jsonb
           where id = $1`,
          [usageId, nextMetadata],
        );
      }
      return;
    }

    await this.db.query(
      `update usage_entries
         set actual_tokens = $2, actual_cost_cents = $3, status = $4, metadata = $5::jsonb
       where id = $1`,
      [usageId, actualTokens, actualCostCents, status, nextMetadata],
    );
  }

  async listUsageEntries(workspaceId: string, limit = 100, day = dateKey()) {
    const start = `${day}T00:00:00.000Z`;
    const end = `${day}T23:59:59.999Z`;
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      user_id: string;
      job_id: string | null;
      provider_id: ProviderId | null;
      model_id: string | null;
      category: UsageLedgerEntry["category"];
      estimate_tokens: number;
      actual_tokens: number;
      estimate_cost_cents: number;
      actual_cost_cents: number;
      status: UsageStatus;
      metadata: unknown;
      created_at: string;
    }>(
      `select *
         from usage_entries
        where workspace_id = $1 and created_at >= $2 and created_at <= $3
        order by created_at desc
        limit $4`,
      [workspaceId, start, end, limit],
    );

    return result.rows.map((row) => ({
      id: row.id,
      workspaceId: row.workspace_id,
      userId: row.user_id,
      jobId: row.job_id,
      providerId: row.provider_id,
      modelId: row.model_id,
      category: row.category,
      estimateTokens: row.estimate_tokens,
      actualTokens: row.actual_tokens,
      estimateCostCents: row.estimate_cost_cents,
      actualCostCents: row.actual_cost_cents,
      status: row.status,
      metadata: parseJson(row.metadata, {}),
      createdAt: row.created_at,
    }));
  }

  async getUsageSummary(workspaceId: string, day = dateKey()) {
    const start = `${day}T00:00:00.000Z`;
    const end = `${day}T23:59:59.999Z`;
    const result = await this.db.query<{
      estimated_cost_cents: number;
      managed_credit_committed_cents: number;
      pending_estimated_cost_cents: number;
      pending_estimated_tokens: number;
      settled_cost_cents: number;
      settled_entry_count: number;
      settled_estimate_cost_cents: number;
      settled_estimate_tokens: number;
      estimated_tokens: number;
      pending_entry_count: number;
      settled_tokens: number;
    }>(
      `select
         coalesce(sum(case when status = 'reversed' then 0 else estimate_cost_cents end), 0)::int as estimated_cost_cents,
         coalesce(sum(
           case
             when status = 'settled'
               and category = 'chat'
               and coalesce(metadata->>'credentialSource', '') = 'environment_managed'
             then actual_cost_cents
             when status = 'estimated'
               and category = 'chat'
               and coalesce(metadata->>'credentialSource', '') = 'environment_managed'
             then estimate_cost_cents
             else 0
           end
         ), 0)::int as managed_credit_committed_cents,
         coalesce(sum(case when status = 'estimated' then estimate_cost_cents else 0 end), 0)::int as pending_estimated_cost_cents,
         coalesce(sum(actual_cost_cents), 0)::int as settled_cost_cents,
         coalesce(sum(case when status = 'settled' then estimate_cost_cents else 0 end), 0)::int as settled_estimate_cost_cents,
         coalesce(sum(case when status = 'reversed' then 0 else estimate_tokens end), 0)::int as estimated_tokens,
         coalesce(sum(case when status = 'estimated' then estimate_tokens else 0 end), 0)::int as pending_estimated_tokens,
         coalesce(sum(actual_tokens), 0)::int as settled_tokens
         ,coalesce(sum(case when status = 'estimated' then 1 else 0 end), 0)::int as pending_entry_count
         ,coalesce(sum(case when status = 'settled' then 1 else 0 end), 0)::int as settled_entry_count
         ,coalesce(sum(case when status = 'settled' then estimate_tokens else 0 end), 0)::int as settled_estimate_tokens
       from usage_entries
       where workspace_id = $1 and created_at >= $2 and created_at <= $3`,
      [workspaceId, start, end],
    );

    const workspace = await this.getWorkspaceById(workspaceId);
    if (!workspace) {
      return null;
    }

    const row = result.rows[0] ?? {
      estimated_cost_cents: 0,
      managed_credit_committed_cents: 0,
      pending_estimated_cost_cents: 0,
      pending_estimated_tokens: 0,
      settled_cost_cents: 0,
      settled_entry_count: 0,
      settled_estimate_cost_cents: 0,
      settled_estimate_tokens: 0,
      estimated_tokens: 0,
      pending_entry_count: 0,
      settled_tokens: 0,
    };

    return {
      workspaceId,
      day,
      estimatedCostCents: row.estimated_cost_cents,
      managedCreditBalanceCents: workspace.managedCreditBalanceCents,
      managedCreditCommittedCents: row.managed_credit_committed_cents,
      billingStatus: workspace.billingStatus,
      lowCreditWarningCents: workspace.lowCreditWarningCents,
      pendingEstimatedCostCents: row.pending_estimated_cost_cents,
      pendingEstimatedTokens: row.pending_estimated_tokens,
      planId: workspace.planId,
      pendingEntryCount: row.pending_entry_count,
      settledCostCents: row.settled_cost_cents,
      settledEntryCount: row.settled_entry_count,
      settledEstimateCostCents: row.settled_estimate_cost_cents,
      settledEstimateTokens: row.settled_estimate_tokens,
      estimatedTokens: row.estimated_tokens,
      settledTokens: row.settled_tokens,
      dailyBudgetCents: workspace.dailyBudgetCents,
      dailyTokenLimit: workspace.dailyTokenLimit,
    };
  }

  async createNotification(input: CreateNotificationInput) {
    const notification: Notification = {
      id: `notification_${randomUUID()}`,
      workspaceId: input.workspaceId,
      userId: input.userId,
      title: input.title,
      body: input.body,
      kind: input.kind,
      entityType: input.entityType,
      entityId: input.entityId,
      readAt: null,
      createdAt: nowIso(),
      payload: input.payload ?? {},
    };

    await this.db.query(
      `insert into notifications (
        id, workspace_id, user_id, title, body, kind, entity_type, entity_id, read_at, created_at, payload
      ) values (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb
      )`,
      [
        notification.id,
        notification.workspaceId,
        notification.userId,
        notification.title,
        notification.body,
        notification.kind,
        notification.entityType,
        notification.entityId,
        notification.readAt,
        notification.createdAt,
        stringifyJson(notification.payload),
      ],
    );

    const devices = await this.db.query<{ device_id: string }>(
      `select device_id
         from notification_devices
        where user_id = $1
          and revoked_at is null
          and (workspace_id is null or workspace_id = $2)`,
      [notification.userId, notification.workspaceId],
    );

    for (const device of devices.rows) {
      await this.db.query(
        `insert into notification_deliveries (
          id, notification_id, workspace_id, user_id, device_id, status, attempt_count,
          last_attempt_at, delivered_at, skipped_at, last_error, last_response, created_at, updated_at
        ) values (
          $1, $2, $3, $4, $5, 'pending', 0,
          null, null, null, null, '{}'::jsonb, $6, $6
        )
        on conflict (notification_id, device_id) do nothing`,
        [
          `notification_delivery_${randomUUID()}`,
          notification.id,
          notification.workspaceId,
          notification.userId,
          device.device_id,
          notification.createdAt,
        ],
      );
    }

    return notification;
  }

  async listNotifications(userId: string, workspaceId?: string | null) {
    const result = workspaceId
      ? await this.db.query<{
          id: string;
          workspace_id: string;
          user_id: string;
          title: string;
          body: string;
          kind: Notification["kind"];
          entity_type: Notification["entityType"];
          entity_id: string;
          read_at: string | null;
          created_at: string;
          payload: unknown;
        }>(
          `select *
             from notifications
            where user_id = $1 and workspace_id = $2
            order by created_at desc`,
          [userId, workspaceId],
        )
      : await this.db.query<{
          id: string;
          workspace_id: string;
          user_id: string;
          title: string;
          body: string;
          kind: Notification["kind"];
          entity_type: Notification["entityType"];
          entity_id: string;
          read_at: string | null;
          created_at: string;
          payload: unknown;
        }>(
          `select *
             from notifications
            where user_id = $1
            order by created_at desc`,
          [userId],
        );

    return result.rows.map((row) => ({
      id: row.id,
      workspaceId: row.workspace_id,
      userId: row.user_id,
      title: row.title,
      body: row.body,
      kind: row.kind,
      entityType: row.entity_type,
      entityId: row.entity_id,
      readAt: row.read_at,
      createdAt: row.created_at,
      payload: parseJson(row.payload, {}),
    }));
  }

  async markNotificationRead(notificationId: string, userId: string) {
    await this.db.query(`update notifications set read_at = $3 where id = $1 and user_id = $2`, [
      notificationId,
      userId,
      nowIso(),
    ]);
  }

  async upsertNotificationDevice(
    record: Omit<NotificationDeviceRecord, "id" | "createdAt" | "updatedAt" | "lastSeenAt" | "revokedAt">,
  ) {
    const existing = await this.db.query<{ id: string }>(
      `select id from notification_devices where user_id = $1 and device_id = $2 limit 1`,
      [record.userId, record.deviceId],
    );
    const timestamp = nowIso();
    const id = existing.rows[0]?.id ?? `notif_device_${randomUUID()}`;

    if (existing.rows[0]) {
      await this.db.query(
        `update notification_devices
           set workspace_id = $3,
               platform = $4,
               push_token_ciphertext = $5,
               push_token_hint = $6,
               app_version = $7,
               locale = $8,
               updated_at = $9,
               last_seen_at = $9,
               revoked_at = null
         where id = $1 and user_id = $2`,
        [
          id,
          record.userId,
          record.workspaceId,
          record.platform,
          record.pushTokenCiphertext,
          record.pushTokenHint,
          record.appVersion,
          record.locale,
          timestamp,
        ],
      );
    } else {
      await this.db.query(
        `insert into notification_devices (
          id, user_id, device_id, workspace_id, platform, push_token_ciphertext, push_token_hint,
          app_version, locale, created_at, updated_at, last_seen_at, revoked_at
        ) values (
          $1, $2, $3, $4, $5, $6, $7,
          $8, $9, $10, $11, $12, $13
        )`,
        [
          id,
          record.userId,
          record.deviceId,
          record.workspaceId,
          record.platform,
          record.pushTokenCiphertext,
          record.pushTokenHint,
          record.appVersion,
          record.locale,
          timestamp,
          timestamp,
          timestamp,
          null,
        ],
      );
    }

    return this.getNotificationDevice(record.userId, record.deviceId);
  }

  async listNotificationDevices(userId: string) {
    const result = await this.db.query<{
      id: string;
      user_id: string;
      device_id: string;
      workspace_id: string | null;
      platform: NotificationDevice["platform"];
      push_token_hint: string;
      app_version: string | null;
      locale: string | null;
      created_at: string;
      updated_at: string;
      last_seen_at: string;
      revoked_at: string | null;
    }>(
      `select
         id, user_id, device_id, workspace_id, platform, push_token_hint,
         app_version, locale, created_at, updated_at, last_seen_at, revoked_at
       from notification_devices
       where user_id = $1
       order by updated_at desc`,
      [userId],
    );

    return result.rows.map((row) => this.mapNotificationDevice(row));
  }

  async getNotificationDevice(userId: string, deviceId: string) {
    const result = await this.db.query<{
      id: string;
      user_id: string;
      device_id: string;
      workspace_id: string | null;
      platform: NotificationDevice["platform"];
      push_token_ciphertext: string;
      push_token_hint: string;
      app_version: string | null;
      locale: string | null;
      created_at: string;
      updated_at: string;
      last_seen_at: string;
      revoked_at: string | null;
    }>(
      `select * from notification_devices where user_id = $1 and device_id = $2 limit 1`,
      [userId, deviceId],
    );
    const row = result.rows[0];
    return row
      ? ({
          ...this.mapNotificationDevice(row),
          pushTokenCiphertext: row.push_token_ciphertext,
        } satisfies NotificationDeviceRecord)
      : null;
  }

  async revokeNotificationDevice(userId: string, deviceId: string) {
    await this.db.query(
      `update notification_devices
         set revoked_at = $3, updated_at = $3
       where user_id = $1 and device_id = $2`,
      [userId, deviceId, nowIso()],
    );
  }

  async listNotificationDeliveriesByWorkspace(workspaceId: string, limit = 25) {
    return this.listNotificationDeliveryHistory({ limit, workspaceId });
  }

  async listNotificationDeliveriesByDevice(userId: string, deviceId: string, limit = 25, workspaceId?: string) {
    return this.listNotificationDeliveryHistory({ deviceId, limit, userId, workspaceId });
  }

  async claimPendingNotificationDeliveries(limit = 20, staleAfterMs = 5 * 60 * 1000) {
    const leaseCutoff = new Date(Date.now() - staleAfterMs).toISOString();
    const candidates = await this.db.query<{
      delivery_id: string;
      notification_id: string;
      workspace_id: string;
      user_id: string;
      device_id: string;
      status: NotificationDeliveryStatus;
      attempt_count: number;
      last_attempt_at: string | null;
      delivered_at: string | null;
      skipped_at: string | null;
      last_error: string | null;
      last_response: unknown;
      created_at: string;
      updated_at: string;
      title: string;
      body: string;
      kind: Notification["kind"];
      entity_type: Notification["entityType"];
      entity_id: string;
      read_at: string | null;
      notification_created_at: string;
      notification_payload: unknown;
      device_row_id: string;
      device_workspace_id: string | null;
      platform: NotificationDevice["platform"];
      push_token_ciphertext: string;
      push_token_hint: string;
      app_version: string | null;
      locale: string | null;
      device_created_at: string;
      device_updated_at: string;
      last_seen_at: string;
      revoked_at: string | null;
    }>(
      `select
         d.id as delivery_id,
         d.notification_id,
         d.workspace_id,
         d.user_id,
         d.device_id,
         d.status,
         d.attempt_count,
         d.last_attempt_at,
         d.delivered_at,
         d.skipped_at,
         d.last_error,
         d.last_response,
         d.created_at,
         d.updated_at,
         n.title,
         n.body,
         n.kind,
         n.entity_type,
         n.entity_id,
         n.read_at,
         n.created_at as notification_created_at,
         n.payload as notification_payload,
         nd.id as device_row_id,
         nd.workspace_id as device_workspace_id,
         nd.platform,
         nd.push_token_ciphertext,
         nd.push_token_hint,
         nd.app_version,
         nd.locale,
         nd.created_at as device_created_at,
         nd.updated_at as device_updated_at,
         nd.last_seen_at,
         nd.revoked_at
       from notification_deliveries d
       inner join notifications n on n.id = d.notification_id
       inner join notification_devices nd on nd.user_id = d.user_id and nd.device_id = d.device_id
      where d.status = 'pending'
         or (d.status = 'processing' and coalesce(d.last_attempt_at, d.updated_at, d.created_at) < $1)
      order by coalesce(d.last_attempt_at, d.updated_at, d.created_at) asc, d.created_at asc
      limit $2`,
      [leaseCutoff, limit],
    );

    const claims: NotificationDeliveryClaim[] = [];
    for (const row of candidates.rows) {
      const claimedAt = nowIso();
      const updated = await this.db.query<{
        id: string;
        notification_id: string;
        workspace_id: string;
        user_id: string;
        device_id: string;
        status: NotificationDeliveryStatus;
        attempt_count: number;
        last_attempt_at: string | null;
        delivered_at: string | null;
        skipped_at: string | null;
        last_error: string | null;
        last_response: unknown;
        created_at: string;
        updated_at: string;
      }>(
        `update notification_deliveries
            set status = 'processing',
                attempt_count = attempt_count + 1,
                last_attempt_at = $2,
                updated_at = $2
          where id = $1
            and (
              status = 'pending'
              or (status = 'processing' and coalesce(last_attempt_at, updated_at, created_at) < $3)
            )
        returning *`,
        [row.delivery_id, claimedAt, leaseCutoff],
      );
      const deliveryRow = updated.rows[0];
      if (!deliveryRow) {
        continue;
      }

      claims.push(
        this.mapNotificationDeliveryClaim({
          delivery: deliveryRow,
          notification: row,
          device: row,
        }),
      );
    }

    return claims;
  }

  async claimReceiptPendingNotificationDeliveries(limit = 20, staleAfterMs = 15 * 1000) {
    const leaseCutoff = new Date(Date.now() - staleAfterMs).toISOString();
    const candidates = await this.db.query<{
      delivery_id: string;
      notification_id: string;
      workspace_id: string;
      user_id: string;
      device_id: string;
      status: NotificationDeliveryStatus;
      attempt_count: number;
      last_attempt_at: string | null;
      delivered_at: string | null;
      skipped_at: string | null;
      last_error: string | null;
      last_response: unknown;
      created_at: string;
      updated_at: string;
      title: string;
      body: string;
      kind: Notification["kind"];
      entity_type: Notification["entityType"];
      entity_id: string;
      read_at: string | null;
      notification_created_at: string;
      notification_payload: unknown;
      device_row_id: string;
      device_workspace_id: string | null;
      platform: NotificationDevice["platform"];
      push_token_ciphertext: string;
      push_token_hint: string;
      app_version: string | null;
      locale: string | null;
      device_created_at: string;
      device_updated_at: string;
      last_seen_at: string;
      revoked_at: string | null;
    }>(
      `select
         d.id as delivery_id,
         d.notification_id,
         d.workspace_id,
         d.user_id,
         d.device_id,
         d.status,
         d.attempt_count,
         d.last_attempt_at,
         d.delivered_at,
         d.skipped_at,
         d.last_error,
         d.last_response,
         d.created_at,
         d.updated_at,
         n.title,
         n.body,
         n.kind,
         n.entity_type,
         n.entity_id,
         n.read_at,
         n.created_at as notification_created_at,
         n.payload as notification_payload,
         nd.id as device_row_id,
         nd.workspace_id as device_workspace_id,
         nd.platform,
         nd.push_token_ciphertext,
         nd.push_token_hint,
         nd.app_version,
         nd.locale,
         nd.created_at as device_created_at,
         nd.updated_at as device_updated_at,
         nd.last_seen_at,
         nd.revoked_at
       from notification_deliveries d
       inner join notifications n on n.id = d.notification_id
       inner join notification_devices nd on nd.user_id = d.user_id and nd.device_id = d.device_id
      where d.status = 'receipt_pending'
        and coalesce(d.last_attempt_at, d.updated_at, d.created_at) < $1
      order by coalesce(d.last_attempt_at, d.updated_at, d.created_at) asc, d.created_at asc
      limit $2`,
      [leaseCutoff, limit],
    );

    const claims: NotificationDeliveryClaim[] = [];
    for (const row of candidates.rows) {
      const claimedAt = nowIso();
      const updated = await this.db.query<{
        id: string;
        notification_id: string;
        workspace_id: string;
        user_id: string;
        device_id: string;
        status: NotificationDeliveryStatus;
        attempt_count: number;
        last_attempt_at: string | null;
        delivered_at: string | null;
        skipped_at: string | null;
        last_error: string | null;
        last_response: unknown;
        created_at: string;
        updated_at: string;
      }>(
        `update notification_deliveries
            set last_attempt_at = $2,
                updated_at = $2
          where id = $1
            and status = 'receipt_pending'
            and coalesce(last_attempt_at, updated_at, created_at) < $3
        returning *`,
        [row.delivery_id, claimedAt, leaseCutoff],
      );
      const deliveryRow = updated.rows[0];
      if (!deliveryRow) {
        continue;
      }

      const attemptResult = await this.db.query<{
        delivery_id: string;
        error_message: string | null;
        finished_at: string | null;
        id: string;
        notification_id: string;
        outcome: NotificationDeliveryAttemptStatus;
        provider: NotificationDeliveryAttemptRecord["provider"];
        request_id: string | null;
        response: unknown;
        started_at: string;
        user_id: string;
        workspace_id: string;
        device_id: string;
      }>(
        `select *
           from notification_delivery_attempts
          where delivery_id = $1
            and outcome = 'receipt_pending'
            and request_id is not null
          order by started_at desc
          limit 1`,
        [row.delivery_id],
      );
      const attemptRow = attemptResult.rows[0];
      if (!attemptRow) {
        await this.db.query(
          `update notification_deliveries
              set status = 'failed',
                  last_error = $2,
                  updated_at = $3
            where id = $1`,
          [row.delivery_id, "receipt_tracking_state_missing", claimedAt],
        );
        continue;
      }

      claims.push(
        this.mapNotificationDeliveryClaim({
          attempt: attemptRow,
          delivery: deliveryRow,
          notification: row,
          device: row,
        }),
      );
    }

    return claims;
  }

  private async listNotificationDeliveryHistory(input: {
    deviceId?: string;
    limit?: number;
    userId?: string;
    workspaceId?: string;
  }) {
    const limit = Math.max(1, Math.min(input.limit ?? 25, 100));
    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (input.workspaceId) {
      params.push(input.workspaceId);
      conditions.push(`d.workspace_id = $${params.length}`);
    }

    if (input.userId) {
      params.push(input.userId);
      conditions.push(`d.user_id = $${params.length}`);
    }

    if (input.deviceId) {
      params.push(input.deviceId);
      conditions.push(`d.device_id = $${params.length}`);
    }

    const deliveries = await this.db.query<{
      created_at: string;
      delivered_at: string | null;
      device_app_version: string | null;
      device_created_at: string;
      device_id: string;
      device_row_id: string;
      device_last_seen_at: string;
      device_locale: string | null;
      device_platform: NotificationDevice["platform"];
      device_push_token_hint: string;
      device_revoked_at: string | null;
      device_updated_at: string;
      device_workspace_id: string | null;
      entity_id: string;
      entity_type: Notification["entityType"];
      kind: Notification["kind"];
      last_attempt_at: string | null;
      last_error: string | null;
      last_response: unknown;
      notification_body: string;
      notification_id: string;
      notification_payload: unknown;
      notification_created_at: string;
      notification_read_at: string | null;
      notification_title: string;
      notification_workspace_id: string;
      notification_user_id: string;
      skipped_at: string | null;
      status: NotificationDeliveryStatus;
      updated_at: string;
      user_id: string;
      attempt_count: number;
      delivery_id: string;
      workspace_id: string;
    }>(
      `select
         d.id as delivery_id,
         d.notification_id,
         d.workspace_id,
         d.user_id,
         d.device_id,
         d.status,
         d.attempt_count,
         d.last_attempt_at,
         d.delivered_at,
         d.skipped_at,
         d.last_error,
         d.last_response,
         d.created_at,
         d.updated_at,
         n.title as notification_title,
         n.body as notification_body,
         n.kind,
         n.entity_type,
         n.entity_id,
         n.read_at as notification_read_at,
         n.created_at as notification_created_at,
         n.workspace_id as notification_workspace_id,
         n.user_id as notification_user_id,
         n.payload as notification_payload,
         nd.id as device_row_id,
         nd.workspace_id as device_workspace_id,
         nd.platform as device_platform,
         nd.push_token_hint as device_push_token_hint,
         nd.app_version as device_app_version,
         nd.locale as device_locale,
         nd.created_at as device_created_at,
         nd.updated_at as device_updated_at,
         nd.last_seen_at as device_last_seen_at,
         nd.revoked_at as device_revoked_at
       from notification_deliveries d
       inner join notifications n on n.id = d.notification_id
       inner join notification_devices nd on nd.user_id = d.user_id and nd.device_id = d.device_id
       ${conditions.length > 0 ? `where ${conditions.join(" and ")}` : ""}
       order by d.created_at desc
       limit ${limit}`,
      params,
    );

    if (deliveries.rows.length === 0) {
      return [];
    }

    const deliveryIds = deliveries.rows.map((row) => row.delivery_id);
    const attemptsResult = await this.db.query<{
      delivery_id: string;
      error_message: string | null;
      finished_at: string | null;
      id: string;
      notification_id: string;
      outcome: NotificationDeliveryAttemptStatus;
      provider: NotificationDeliveryAttemptRecord["provider"];
      request_id: string | null;
      response: unknown;
      started_at: string;
      user_id: string;
      workspace_id: string;
      device_id: string;
    }>(
      `select *
         from notification_delivery_attempts
        where delivery_id = any($1::text[])
        order by started_at desc`,
      [deliveryIds],
    );

    const attemptsByDeliveryId = new Map<string, NotificationDeliveryAttempt[]>();
    for (const row of attemptsResult.rows) {
      const attempts = attemptsByDeliveryId.get(row.delivery_id) ?? [];
      attempts.push(this.mapNotificationDeliveryAttempt(row));
      attemptsByDeliveryId.set(row.delivery_id, attempts);
    }

    return deliveries.rows.map((row) =>
      this.mapNotificationDeliveryHistory({
        attempts: attemptsByDeliveryId.get(row.delivery_id) ?? [],
        delivery: this.mapNotificationDelivery({
          attempt_count: row.attempt_count,
          created_at: row.created_at,
          delivered_at: row.delivered_at,
          device_id: row.device_id,
          id: row.delivery_id,
          last_attempt_at: row.last_attempt_at,
          last_error: row.last_error,
          last_response: row.last_response,
          notification_id: row.notification_id,
          skipped_at: row.skipped_at,
          status: row.status,
          updated_at: row.updated_at,
          user_id: row.user_id,
          workspace_id: row.workspace_id,
        }),
        device: {
          appVersion: row.device_app_version,
          createdAt: row.device_created_at,
          deviceId: row.device_id,
          id: row.device_row_id,
          lastSeenAt: row.device_last_seen_at,
          locale: row.device_locale,
          platform: row.device_platform,
          pushTokenHint: row.device_push_token_hint,
          revokedAt: row.device_revoked_at,
          updatedAt: row.device_updated_at,
          userId: row.user_id,
          workspaceId: row.device_workspace_id,
        },
        notification: {
          body: row.notification_body,
          createdAt: row.notification_created_at,
          entityId: row.entity_id,
          entityType: row.entity_type,
          id: row.notification_id,
          kind: row.kind,
          payload: parseJson(row.notification_payload, {}),
          readAt: row.notification_read_at,
          title: row.notification_title,
          userId: row.notification_user_id,
          workspaceId: row.notification_workspace_id,
        },
      }),
    );
  }

  async startNotificationDeliveryAttempt(input: {
    claim: NotificationDeliveryClaim;
    provider: "expo" | "unsupported";
  }) {
    const startedAt = nowIso();
    const attempt: NotificationDeliveryAttempt = {
      id: `notification_delivery_attempt_${randomUUID()}`,
      deliveryId: input.claim.delivery.id,
      notificationId: input.claim.notification.id,
      workspaceId: input.claim.notification.workspaceId,
      userId: input.claim.notification.userId,
      deviceId: input.claim.device.deviceId,
      provider: input.provider,
      outcome: "started",
      requestId: null,
      response: {},
      errorMessage: null,
      startedAt,
      finishedAt: null,
    };

    await this.db.query(
      `insert into notification_delivery_attempts (
        id, delivery_id, notification_id, workspace_id, user_id, device_id,
        provider, outcome, request_id, response, error_message, started_at, finished_at
      ) values (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10::jsonb, $11, $12, $13
      )`,
      [
        attempt.id,
        attempt.deliveryId,
        attempt.notificationId,
        attempt.workspaceId,
        attempt.userId,
        attempt.deviceId,
        attempt.provider,
        attempt.outcome,
        attempt.requestId,
        stringifyJson(attempt.response),
        attempt.errorMessage,
        attempt.startedAt,
        attempt.finishedAt,
      ],
    );

    return attempt;
  }

  async finishNotificationDeliveryAttempt(input: {
    attemptId: string;
    deliveryId: string;
    deliveryAttemptCount: number;
    errorMessage?: string | null;
    outcome: Exclude<NotificationDeliveryAttemptStatus, "started">;
    requestId?: string | null;
    response?: JsonRecord;
  }) {
    const finishedAt = input.outcome === "receipt_pending" ? null : nowIso();
    const deliveryUpdatedAt = nowIso();
    const response = input.response ?? {};

    await this.db.query(
      `update notification_delivery_attempts
         set outcome = $2,
             request_id = $3,
             response = $4::jsonb,
             error_message = $5,
             finished_at = $6
       where id = $1`,
      [
        input.attemptId,
        input.outcome,
        input.requestId ?? null,
        stringifyJson(response),
        input.errorMessage ?? null,
        finishedAt,
      ],
    );

    const deliveryUpdate = await this.db.query<{
      id: string;
      notification_id: string;
      workspace_id: string;
      user_id: string;
      device_id: string;
      status: NotificationDeliveryStatus;
      attempt_count: number;
      last_attempt_at: string | null;
      delivered_at: string | null;
      skipped_at: string | null;
      last_error: string | null;
      last_response: unknown;
      created_at: string;
      updated_at: string;
    }>(
      `update notification_deliveries
         set status = $3,
             delivered_at = case when $3 = 'delivered' then $5 else delivered_at end,
             skipped_at = case when $3 = 'skipped' then $5 else skipped_at end,
             last_error = $4,
             last_response = $6::jsonb,
             updated_at = $5
       where id = $1
         and attempt_count = $2
         and status in ('processing', 'receipt_pending')
       returning *`,
      [
        input.deliveryId,
        input.deliveryAttemptCount,
        input.outcome,
        input.errorMessage ?? null,
        deliveryUpdatedAt,
        stringifyJson(response),
      ],
    );

    return deliveryUpdate.rows[0] ? this.mapNotificationDelivery(deliveryUpdate.rows[0]) : null;
  }

  async createRiskEvent(input: CreateRiskEventInput) {
    const riskEvent: RiskEvent = {
      acknowledgedAt: null,
      acknowledgedByUserId: null,
      id: `risk_${randomUUID()}`,
      workspaceId: input.workspaceId,
      userId: input.userId ?? null,
      jobId: input.jobId ?? null,
      severity: input.severity,
      score: input.score,
      reason: input.reason,
      resolvedAt: null,
      resolvedByUserId: null,
      resolutionNote: null,
      action: input.action,
      status: "open",
      createdAt: nowIso(),
      payload: input.payload ?? {},
    };

    await this.db.query(
      `insert into risk_events (
        id, workspace_id, user_id, job_id, severity, score, reason, action, status,
        acknowledged_at, acknowledged_by_user_id, resolved_at, resolved_by_user_id,
        resolution_note, created_at, payload
      ) values (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16::jsonb
      )`,
      [
        riskEvent.id,
        riskEvent.workspaceId,
        riskEvent.userId,
        riskEvent.jobId,
        riskEvent.severity,
        riskEvent.score,
        riskEvent.reason,
        riskEvent.action,
        riskEvent.status,
        riskEvent.acknowledgedAt,
        riskEvent.acknowledgedByUserId,
        riskEvent.resolvedAt,
        riskEvent.resolvedByUserId,
        riskEvent.resolutionNote,
        riskEvent.createdAt,
        stringifyJson(riskEvent.payload),
      ],
    );

    return riskEvent;
  }

  async createOrMergeRiskEvent(input: CreateOrMergeRiskEventInput) {
    const existing = await this.db.query<{
      id: string;
      workspace_id: string;
      user_id: string | null;
      job_id: string | null;
      severity: RiskEvent["severity"];
      score: number;
      reason: string;
      action: RiskEvent["action"];
      status: RiskEvent["status"];
      acknowledged_at: string | null;
      acknowledged_by_user_id: string | null;
      resolved_at: string | null;
      resolved_by_user_id: string | null;
      resolution_note: string | null;
      created_at: string;
      payload: unknown;
    }>(
      `select *
         from risk_events
        where workspace_id = $1
          and user_id is not distinct from $2
          and reason = $3
          and action = $4
          and status <> 'resolved'
          and payload->>'aggregationKey' = $5
        order by ${getRiskEventSortExpression()}
        limit 1`,
      [input.workspaceId, input.userId ?? null, input.reason, input.action, input.aggregationKey],
    );

    if (!existing.rows[0]) {
      const createdAt = nowIso();
      return this.createRiskEvent({
        ...input,
        payload: {
          ...(input.payload ?? {}),
          aggregationKey: input.aggregationKey,
          firstSeenAt: createdAt,
          lastSeenAt: createdAt,
          occurrenceCount: 1,
          recentJobIds: input.jobId ? [input.jobId] : [],
        },
      });
    }

    const current = existing.rows[0];
    const currentPayload = parseJson<JsonRecord>(current.payload, {});
    const nextSeenAt = nowIso();
    const currentOccurrenceCount = Number(currentPayload.occurrenceCount);
    const recentJobIds = Array.from(
      new Set(
        [
          ...(Array.isArray(currentPayload.recentJobIds)
            ? currentPayload.recentJobIds.filter((value): value is string => typeof value === "string")
            : []),
          ...(input.jobId ? [input.jobId] : []),
        ].filter(Boolean),
      ),
    ).slice(-5);
    const nextPayload: JsonRecord = {
      ...currentPayload,
      ...(input.payload ?? {}),
      aggregationKey: input.aggregationKey,
      firstSeenAt:
        typeof currentPayload.firstSeenAt === "string" && currentPayload.firstSeenAt.length > 0
          ? currentPayload.firstSeenAt
          : current.created_at,
      lastSeenAt: nextSeenAt,
      occurrenceCount:
        Number.isFinite(currentOccurrenceCount) && currentOccurrenceCount > 0 ? currentOccurrenceCount + 1 : 2,
      recentJobIds,
    };

    const updated = await this.db.query<{
      id: string;
      workspace_id: string;
      user_id: string | null;
      job_id: string | null;
      severity: RiskEvent["severity"];
      score: number;
      reason: string;
      action: RiskEvent["action"];
      status: RiskEvent["status"];
      acknowledged_at: string | null;
      acknowledged_by_user_id: string | null;
      resolved_at: string | null;
      resolved_by_user_id: string | null;
      resolution_note: string | null;
      created_at: string;
      payload: unknown;
    }>(
      `update risk_events
          set job_id = coalesce($2, job_id),
              score = greatest(score, $3),
              payload = $4::jsonb
        where id = $1
        returning *`,
      [current.id, input.jobId ?? null, input.score, stringifyJson(nextPayload)],
    );

    return updated.rows[0] ? this.mapRiskEvent(updated.rows[0]) : this.mapRiskEvent(current);
  }

  async getRiskEventById(id: string) {
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      user_id: string | null;
      job_id: string | null;
      severity: RiskEvent["severity"];
      score: number;
      reason: string;
      action: RiskEvent["action"];
      status: RiskEvent["status"];
      acknowledged_at: string | null;
      acknowledged_by_user_id: string | null;
      resolved_at: string | null;
      resolved_by_user_id: string | null;
      resolution_note: string | null;
      created_at: string;
      payload: unknown;
    }>(`select * from risk_events where id = $1 limit 1`, [id]);

    return result.rows[0] ? this.mapRiskEvent(result.rows[0]) : null;
  }

  async acknowledgeRiskEvent(input: AcknowledgeRiskEventInput) {
    const acknowledgedAt = nowIso();
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      user_id: string | null;
      job_id: string | null;
      severity: RiskEvent["severity"];
      score: number;
      reason: string;
      action: RiskEvent["action"];
      status: RiskEvent["status"];
      acknowledged_at: string | null;
      acknowledged_by_user_id: string | null;
      resolved_at: string | null;
      resolved_by_user_id: string | null;
      resolution_note: string | null;
      created_at: string;
      payload: unknown;
    }>(
       `update risk_events
          set status = 'acknowledged',
              acknowledged_at = coalesce(acknowledged_at, $2),
              acknowledged_by_user_id = coalesce(acknowledged_by_user_id, $3),
              resolution_note = case
                when $4::text is null or $4::text = '' then resolution_note
                else $4::text
              end
        where id = $1
          and status <> 'resolved'
        returning *`,
      [input.id, acknowledgedAt, input.acknowledgedByUserId, input.resolutionNote ?? null],
    );

    return result.rows[0] ? this.mapRiskEvent(result.rows[0]) : null;
  }

  async resolveRiskEvent(input: ResolveRiskEventInput) {
    const resolvedAt = nowIso();
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      user_id: string | null;
      job_id: string | null;
      severity: RiskEvent["severity"];
      score: number;
      reason: string;
      action: RiskEvent["action"];
      status: RiskEvent["status"];
      acknowledged_at: string | null;
      acknowledged_by_user_id: string | null;
      resolved_at: string | null;
      resolved_by_user_id: string | null;
      resolution_note: string | null;
      created_at: string;
      payload: unknown;
    }>(
      `update risk_events
         set status = 'resolved',
             acknowledged_at = coalesce(acknowledged_at, $2),
             acknowledged_by_user_id = coalesce(acknowledged_by_user_id, $3),
             resolved_at = coalesce(resolved_at, $2),
             resolved_by_user_id = coalesce(resolved_by_user_id, $3),
             resolution_note = case
               when $4::text is null or $4::text = '' then resolution_note
               else $4::text
             end
       where id = $1
       returning *`,
      [input.id, resolvedAt, input.resolvedByUserId, input.resolutionNote ?? null],
    );

    return result.rows[0] ? this.mapRiskEvent(result.rows[0]) : null;
  }

  async listRiskEvents(
    workspaceId?: string | null,
    options?: { limit?: number; status?: "acknowledged" | "active" | "all" | "open" | "resolved" },
  ) {
    const limit =
      typeof options?.limit === "number" && Number.isInteger(options.limit) && options.limit > 0
        ? options.limit
        : null;
    const status = options?.status && options.status !== "all" ? options.status : null;
    const result = workspaceId
      ? await this.db.query<{
          id: string;
          workspace_id: string;
          user_id: string | null;
          job_id: string | null;
          severity: RiskEvent["severity"];
          score: number;
          reason: string;
          action: RiskEvent["action"];
          status: RiskEvent["status"];
          acknowledged_at: string | null;
          acknowledged_by_user_id: string | null;
          resolved_at: string | null;
          resolved_by_user_id: string | null;
          resolution_note: string | null;
          created_at: string;
          payload: unknown;
        }>(
          status === "active" && limit
            ? `select * from risk_events where workspace_id = $1 and status <> 'resolved' order by ${getRiskEventSortExpression()} limit $2`
            : status === "active"
              ? `select * from risk_events where workspace_id = $1 and status <> 'resolved' order by ${getRiskEventSortExpression()}`
              : status && limit
                ? `select * from risk_events where workspace_id = $1 and status = $2 order by ${getRiskEventSortExpression()} limit $3`
                : status
                  ? `select * from risk_events where workspace_id = $1 and status = $2 order by ${getRiskEventSortExpression()}`
                  : limit
                    ? `select * from risk_events where workspace_id = $1 order by ${getRiskEventSortExpression()} limit $2`
                    : `select * from risk_events where workspace_id = $1 order by ${getRiskEventSortExpression()}`,
          status === "active" && limit
            ? [workspaceId, limit]
            : status === "active"
              ? [workspaceId]
              : status && limit
                ? [workspaceId, status, limit]
                : status
                  ? [workspaceId, status]
                  : limit
                    ? [workspaceId, limit]
                    : [workspaceId],
        )
      : await this.db.query<{
          id: string;
          workspace_id: string;
          user_id: string | null;
          job_id: string | null;
          severity: RiskEvent["severity"];
          score: number;
          reason: string;
          action: RiskEvent["action"];
          status: RiskEvent["status"];
          acknowledged_at: string | null;
          acknowledged_by_user_id: string | null;
          resolved_at: string | null;
          resolved_by_user_id: string | null;
          resolution_note: string | null;
          created_at: string;
          payload: unknown;
        }>(
          status === "active"
            ? `select * from risk_events where status <> 'resolved' order by ${getRiskEventSortExpression()} limit $1`
            : status
              ? `select * from risk_events where status = $1 order by ${getRiskEventSortExpression()} limit $2`
              : `select * from risk_events order by ${getRiskEventSortExpression()} limit $1`,
          status === "active" ? [limit ?? 200] : status ? [status, limit ?? 200] : [limit ?? 200],
        );

    return result.rows.map((row) => this.mapRiskEvent(row));
  }

  private mapRiskEvent(row: {
    id: string;
    workspace_id: string;
    user_id: string | null;
    job_id: string | null;
    severity: RiskEvent["severity"];
    score: number;
    reason: string;
    action: RiskEvent["action"];
    status: RiskEvent["status"];
    acknowledged_at: string | null;
    acknowledged_by_user_id: string | null;
    resolved_at: string | null;
    resolved_by_user_id: string | null;
    resolution_note: string | null;
    created_at: string;
    payload: unknown;
  }): RiskEvent {
    return {
      acknowledgedAt: row.acknowledged_at,
      acknowledgedByUserId: row.acknowledged_by_user_id,
      action: row.action,
      createdAt: row.created_at,
      id: row.id,
      jobId: row.job_id,
      reason: row.reason,
      resolvedAt: row.resolved_at,
      resolvedByUserId: row.resolved_by_user_id,
      resolutionNote: row.resolution_note,
      score: row.score,
      severity: row.severity,
      status: row.status,
      payload: parseJson(row.payload, {}),
      userId: row.user_id,
      workspaceId: row.workspace_id,
    };
  }

  private mapAiDisclosureAcknowledgement(row: {
    id: string;
    user_id: string;
    workspace_id: string;
    provider_id: ProviderId;
    provider_label: string;
    model_id: string;
    model_label: string;
    credential_source: AiDisclosureAcknowledgementRecord["credentialSource"];
    request_path: AiDisclosureAcknowledgementRecord["requestPath"];
    thread_label: string;
    first_acknowledged_at: string;
    acknowledged_at: string;
    last_device_id: string | null;
  }): AiDisclosureAcknowledgementRecord {
    return {
      acknowledgedAt: row.acknowledged_at,
      credentialSource: row.credential_source,
      firstAcknowledgedAt: row.first_acknowledged_at,
      id: row.id,
      lastDeviceId: row.last_device_id,
      modelId: row.model_id,
      modelLabel: row.model_label,
      providerId: row.provider_id,
      providerLabel: row.provider_label,
      requestPath: row.request_path,
      threadLabel: row.thread_label,
      userId: row.user_id,
      workspaceId: row.workspace_id,
    };
  }

  async acknowledgeAiDisclosure(record: Omit<AiDisclosureAcknowledgementRecord, "acknowledgedAt" | "firstAcknowledgedAt" | "id">) {
    const timestamp = nowIso();
    const acknowledgement = await this.db.query<{
      id: string;
      user_id: string;
      workspace_id: string;
      provider_id: ProviderId;
      provider_label: string;
      model_id: string;
      model_label: string;
      credential_source: AiDisclosureAcknowledgementRecord["credentialSource"];
      request_path: AiDisclosureAcknowledgementRecord["requestPath"];
      thread_label: string;
      first_acknowledged_at: string;
      acknowledged_at: string;
      last_device_id: string | null;
    }>(
      `insert into ai_disclosure_acknowledgements (
         id, user_id, workspace_id, provider_id, provider_label, model_id, model_label,
         credential_source, request_path, thread_label, first_acknowledged_at, acknowledged_at, last_device_id
       ) values (
         $1, $2, $3, $4, $5, $6, $7,
         $8, $9, $10, $11, $12, $13
       )
       on conflict (user_id, workspace_id, provider_id) do update
         set provider_label = excluded.provider_label,
             model_id = excluded.model_id,
             model_label = excluded.model_label,
             credential_source = excluded.credential_source,
             request_path = excluded.request_path,
             thread_label = excluded.thread_label,
             acknowledged_at = excluded.acknowledged_at,
             last_device_id = excluded.last_device_id
       returning *`,
      [
        `ai_disclosure_${randomUUID()}`,
        record.userId,
        record.workspaceId,
        record.providerId,
        record.providerLabel,
        record.modelId,
        record.modelLabel,
        record.credentialSource,
        record.requestPath,
        record.threadLabel,
        timestamp,
        timestamp,
        record.lastDeviceId,
      ],
    );

    const row = acknowledgement.rows[0];
    if (!row) {
      throw new Error("AI_DISCLOSURE_ACKNOWLEDGEMENT_MISSING");
    }
    return this.mapAiDisclosureAcknowledgement(row);
  }

  async getAiDisclosureAcknowledgement(userId: string, workspaceId: string, providerId: ProviderId) {
    const result = await this.db.query<{
      id: string;
      user_id: string;
      workspace_id: string;
      provider_id: ProviderId;
      provider_label: string;
      model_id: string;
      model_label: string;
      credential_source: AiDisclosureAcknowledgementRecord["credentialSource"];
      request_path: AiDisclosureAcknowledgementRecord["requestPath"];
      thread_label: string;
      first_acknowledged_at: string;
      acknowledged_at: string;
      last_device_id: string | null;
    }>(
      `select *
         from ai_disclosure_acknowledgements
        where user_id = $1 and workspace_id = $2 and provider_id = $3
        limit 1`,
      [userId, workspaceId, providerId],
    );

    const row = result.rows[0];
    return row ? this.mapAiDisclosureAcknowledgement(row) : null;
  }

  async listAiDisclosureAcknowledgements(userId: string, workspaceId: string) {
    const result = await this.db.query<{
      id: string;
      user_id: string;
      workspace_id: string;
      provider_id: ProviderId;
      provider_label: string;
      model_id: string;
      model_label: string;
      credential_source: AiDisclosureAcknowledgementRecord["credentialSource"];
      request_path: AiDisclosureAcknowledgementRecord["requestPath"];
      thread_label: string;
      first_acknowledged_at: string;
      acknowledged_at: string;
      last_device_id: string | null;
    }>(
      `select *
         from ai_disclosure_acknowledgements
        where user_id = $1 and workspace_id = $2
        order by acknowledged_at desc`,
      [userId, workspaceId],
    );

    return result.rows.map((row) => this.mapAiDisclosureAcknowledgement(row));
  }

  async saveProviderKey(record: Omit<ProviderKeyRecord, "id" | "createdAt" | "updatedAt">) {
    const existing = await this.db.query<{ id: string }>(
      `select id from provider_keys where workspace_id = $1 and provider_id = $2 limit 1`,
      [record.workspaceId, record.providerId],
    );
    const timestamp = nowIso();
    const id = existing.rows[0]?.id ?? `provider_key_${randomUUID()}`;

    if (existing.rows[0]) {
      await this.db.query(
        `update provider_keys
           set user_id = $3,
               label = $4,
               secret_ciphertext = $5,
               secret_hint = $6,
               updated_at = $7
         where id = $1 and workspace_id = $2`,
        [
          id,
          record.workspaceId,
          record.userId,
          record.label,
          record.secretCiphertext,
          record.secretHint,
          timestamp,
        ],
      );
    } else {
      await this.db.query(
        `insert into provider_keys (
          id, workspace_id, user_id, provider_id, label, secret_ciphertext, secret_hint, created_at, updated_at
        ) values (
          $1, $2, $3, $4, $5, $6, $7, $8, $9
        )`,
        [
          id,
          record.workspaceId,
          record.userId,
          record.providerId,
          record.label,
          record.secretCiphertext,
          record.secretHint,
          timestamp,
          timestamp,
        ],
      );
    }

    return this.getProviderKey(record.workspaceId, record.providerId);
  }

  async listProviderKeys(workspaceId: string) {
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      user_id: string;
      provider_id: ProviderId;
      label: string;
      secret_hint: string;
      created_at: string;
      updated_at: string;
    }>(
      `select id, workspace_id, user_id, provider_id, label, secret_hint, created_at, updated_at
         from provider_keys
        where workspace_id = $1
        order by updated_at desc`,
      [workspaceId],
    );

    return result.rows.map((row) => ({
      id: row.id,
      workspaceId: row.workspace_id,
      userId: row.user_id,
      providerId: row.provider_id,
      label: row.label,
      secretHint: row.secret_hint,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  async getProviderKeyById(providerKeyId: string) {
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      user_id: string;
      provider_id: ProviderId;
      label: string;
      secret_ciphertext: string;
      secret_hint: string;
      created_at: string;
      updated_at: string;
    }>(
      `select * from provider_keys where id = $1 limit 1`,
      [providerKeyId],
    );
    const row = result.rows[0];
    return row
      ? ({
          id: row.id,
          workspaceId: row.workspace_id,
          userId: row.user_id,
          providerId: row.provider_id,
          label: row.label,
          secretCiphertext: row.secret_ciphertext,
          secretHint: row.secret_hint,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        } satisfies ProviderKeyRecord)
      : null;
  }

  async getProviderKey(workspaceId: string, providerId: ProviderId) {
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      user_id: string;
      provider_id: ProviderId;
      label: string;
      secret_ciphertext: string;
      secret_hint: string;
      created_at: string;
      updated_at: string;
    }>(
      `select * from provider_keys where workspace_id = $1 and provider_id = $2 limit 1`,
      [workspaceId, providerId],
    );
    const row = result.rows[0];
    return row
      ? ({
          id: row.id,
          workspaceId: row.workspace_id,
          userId: row.user_id,
          providerId: row.provider_id,
          label: row.label,
          secretCiphertext: row.secret_ciphertext,
          secretHint: row.secret_hint,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        } satisfies ProviderKeyRecord)
      : null;
  }

  async deleteProviderKey(providerKeyId: string) {
    const existing = await this.getProviderKeyById(providerKeyId);
    if (!existing) {
      return null;
    }

    await this.db.query(`delete from provider_keys where id = $1`, [providerKeyId]);
    return existing;
  }

  async createWorkspaceBillingEvent(input: {
    workspaceId: string;
    userId: string;
    eventType: WorkspaceBillingEventRecord["eventType"];
    balanceAfterCents: number;
    deltaCents?: number | null;
    fromValue?: string | null;
    toValue?: string | null;
    metadata?: JsonRecord;
  }) {
    const event: WorkspaceBillingEventRecord = {
      id: `billing_event_${randomUUID()}`,
      workspaceId: input.workspaceId,
      userId: input.userId,
      eventType: input.eventType,
      balanceAfterCents: input.balanceAfterCents,
      deltaCents: input.deltaCents ?? null,
      fromValue: input.fromValue ?? null,
      toValue: input.toValue ?? null,
      metadata: input.metadata ?? {},
      createdAt: nowIso(),
    };

    await this.db.query(
      `insert into workspace_billing_events (
        id, workspace_id, user_id, event_type, balance_after_cents, delta_cents, from_value, to_value, metadata, created_at
      ) values (
        $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10
      )`,
      [
        event.id,
        event.workspaceId,
        event.userId,
        event.eventType,
        event.balanceAfterCents,
        event.deltaCents,
        event.fromValue,
        event.toValue,
        stringifyJson(event.metadata),
        event.createdAt,
      ],
    );

    return event;
  }

  async listWorkspaceBillingEvents(workspaceId: string, limit = 20) {
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      user_id: string;
      event_type: WorkspaceBillingEventRecord["eventType"];
      balance_after_cents: number;
      delta_cents: number | null;
      from_value: string | null;
      to_value: string | null;
      metadata: unknown;
      created_at: string;
    }>(
      `select *
         from workspace_billing_events
        where workspace_id = $1
        order by created_at desc
        limit $2`,
      [workspaceId, limit],
    );

    return result.rows.map((row) => ({
      balanceAfterCents: row.balance_after_cents,
      createdAt: row.created_at,
      deltaCents: row.delta_cents,
      eventType: row.event_type,
      fromValue: row.from_value,
      id: row.id,
      metadata: parseJson(row.metadata, {}),
      toValue: row.to_value,
      userId: row.user_id,
      workspaceId: row.workspace_id,
    }));
  }

  async getIdempotency(scope: string, key: string, requestHash: string) {
    const result = await this.db.query<{
      id: string;
      scope: string;
      key_hash: string;
      request_hash: string;
      response_json: unknown;
      created_at: string;
    }>(
      `select * from idempotency_keys where scope = $1 and key_hash = $2 and request_hash = $3 limit 1`,
      [scope, hashToken(key), requestHash],
    );
    const row = result.rows[0];
    return row
      ? ({
          id: row.id,
          scope: row.scope,
          keyHash: row.key_hash,
          requestHash: row.request_hash,
          responseJson: parseJson(row.response_json, null),
          createdAt: row.created_at,
        } satisfies IdempotencyRecord)
      : null;
  }

  async beginIdempotency(scope: string, key: string, requestHash: string): Promise<BeginIdempotencyResult> {
    const keyHash = hashToken(key);

    const insert = await this.db.query<{ id: string }>(
      `insert into idempotency_keys (id, scope, key_hash, request_hash, response_json, created_at)
       values ($1, $2, $3, $4, null, $5)
       on conflict (scope, key_hash) do nothing
       returning id`,
      [`idem_${randomUUID()}`, scope, keyHash, requestHash, nowIso()],
    );

    if (insert.rows[0]?.id) {
      return {
        state: "claimed",
      };
    }

    const existing = await this.db.query<{
      request_hash: string;
      response_json: unknown;
    }>(
      `select request_hash, response_json
         from idempotency_keys
        where scope = $1 and key_hash = $2
        limit 1`,
      [scope, keyHash],
    );

    const row = existing.rows[0];
    if (!row) {
      return {
        state: "claimed",
      };
    }

    if (row.request_hash !== requestHash) {
      return {
        state: "mismatch",
      };
    }

    const responseJson = parseJson(row.response_json, null);
    if (responseJson) {
      return {
        responseJson,
        state: "completed",
      };
    }

    return {
      state: "pending",
    };
  }

  async completeIdempotency(scope: string, key: string, requestHash: string, responseJson: JsonRecord | null) {
    const record: IdempotencyRecord = {
      id: `idem_${randomUUID()}`,
      scope,
      keyHash: hashToken(key),
      requestHash,
      responseJson,
      createdAt: nowIso(),
    };

    await this.db.query(
      `update idempotency_keys
          set response_json = $4::jsonb
        where scope = $1
          and key_hash = $2
          and request_hash = $3
          and response_json is null`,
      [record.scope, record.keyHash, record.requestHash, stringifyJson(responseJson)],
    );

    return record;
  }

  async releaseIdempotency(scope: string, key: string, requestHash: string) {
    await this.db.query(
      `delete from idempotency_keys
        where scope = $1
          and key_hash = $2
          and request_hash = $3
          and response_json is null`,
      [scope, hashToken(key), requestHash],
    );
  }

  async createArtifact(record: Omit<ArtifactRecord, "id" | "createdAt">) {
    const artifact: ArtifactRecord = {
      id: `artifact_${randomUUID()}`,
      workspaceId: record.workspaceId,
      projectId: record.projectId,
      jobId: record.jobId,
      kind: record.kind,
      path: record.path,
      contentType: record.contentType,
      sizeBytes: record.sizeBytes,
      createdAt: nowIso(),
      expiresAt: record.expiresAt,
      metadata: record.metadata,
    };

    await this.db.query(
      `insert into artifacts (
        id, workspace_id, project_id, job_id, kind, path, content_type, size_bytes, created_at, expires_at, metadata
      ) values (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb
      )`,
      [
        artifact.id,
        artifact.workspaceId,
        artifact.projectId,
        artifact.jobId,
        artifact.kind,
        artifact.path,
        artifact.contentType,
        artifact.sizeBytes,
        artifact.createdAt,
        artifact.expiresAt,
        stringifyJson(artifact.metadata),
      ],
    );

    return artifact;
  }

  async listArtifacts(projectId: string) {
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      project_id: string | null;
      job_id: string | null;
      kind: ArtifactRecord["kind"];
      path: string;
      content_type: string;
      size_bytes: number;
      created_at: string;
      expires_at: string | null;
      metadata: unknown;
    }>(`select * from artifacts where project_id = $1 order by created_at desc`, [projectId]);

    return result.rows.map((row) => ({
      id: row.id,
      workspaceId: row.workspace_id,
      projectId: row.project_id,
      jobId: row.job_id,
      kind: row.kind,
      path: row.path,
      contentType: row.content_type,
      sizeBytes: row.size_bytes,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      metadata: parseJson(row.metadata, {}),
    }));
  }

  async getArtifact(artifactId: string) {
    const result = await this.db.query<{
      id: string;
      workspace_id: string;
      project_id: string | null;
      job_id: string | null;
      kind: ArtifactRecord["kind"];
      path: string;
      content_type: string;
      size_bytes: number;
      created_at: string;
      expires_at: string | null;
      metadata: unknown;
    }>(`select * from artifacts where id = $1 limit 1`, [artifactId]);
    const row = result.rows[0];
    return row
      ? ({
          id: row.id,
          workspaceId: row.workspace_id,
          projectId: row.project_id,
          jobId: row.job_id,
          kind: row.kind,
          path: row.path,
          contentType: row.content_type,
          sizeBytes: row.size_bytes,
          createdAt: row.created_at,
          expiresAt: row.expires_at,
          metadata: parseJson(row.metadata, {}),
        } satisfies ArtifactRecord)
      : null;
  }

  async seedStarterProject(workspaceId: string) {
    const existing = await this.listProjects(workspaceId);
    if (existing.length > 0) {
      return existing[0];
    }

    const project = await this.createProject({
      workspaceId,
      name: "Starter Preview",
      type: "website",
    });

    await this.upsertProjectFile(
      project.id,
      "index.html",
      `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Flaude Starter</title>
    <style>
      body {
        font-family: ui-sans-serif, system-ui, sans-serif;
        margin: 0;
        background: linear-gradient(135deg, #fef6e8, #f7e6d3);
        color: #1f1a17;
        min-height: 100vh;
        display: grid;
        place-items: center;
      }
      main {
        background: rgba(255, 255, 255, 0.78);
        padding: 2rem;
        border-radius: 1.5rem;
        max-width: 28rem;
        box-shadow: 0 24px 64px rgba(96, 57, 31, 0.15);
      }
    </style>
  </head>
  <body>
    <main>
      <p>Flaude preview artifact</p>
      <h1>Hello from your mobile workspace.</h1>
      <p>Edit project files, run build jobs, and reopen this preview from the phone.</p>
    </main>
  </body>
</html>`,
    );

    return project;
  }

  private mapWorkspace(row: {
    id: string;
    name: string;
    status: WorkspaceStatus;
    plan_id: Workspace["planId"];
    billing_status: Workspace["billingStatus"];
    daily_budget_cents: number;
    daily_token_limit: number;
    managed_credit_balance_cents: number;
    low_credit_warning_cents: number;
    created_at: string;
  }): Workspace {
    return {
      id: row.id,
      name: row.name,
      status: row.status,
      planId: row.plan_id,
      billingStatus: row.billing_status,
      dailyBudgetCents: row.daily_budget_cents,
      dailyTokenLimit: row.daily_token_limit,
      managedCreditBalanceCents: row.managed_credit_balance_cents,
      lowCreditWarningCents: row.low_credit_warning_cents,
      createdAt: row.created_at,
    };
  }

  private mapProject(row: {
    id: string;
    workspace_id: string;
    name: string;
    type: Project["type"];
    preview_url: string | null;
    created_at: string;
  }): Project {
    return {
      id: row.id,
      workspaceId: row.workspace_id,
      name: row.name,
      type: row.type,
      previewUrl: row.preview_url,
      createdAt: row.created_at,
    };
  }

  private mapChatSession(row: {
    id: string;
    workspace_id: string;
    project_id: string | null;
    title: string;
    provider_id: ProviderId;
    model_id: string;
    conversation_mode: ConversationMode;
    created_at: string;
    updated_at: string;
  }): ChatSession {
    return {
      id: row.id,
      workspaceId: row.workspace_id,
      projectId: row.project_id,
      title: row.title,
      providerId: row.provider_id,
      modelId: row.model_id,
      conversationMode: row.conversation_mode ?? "planning",
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private mapTerminalSession(row: {
    id: string;
    workspace_id: string;
    project_id: string | null;
    title: string;
    status: TerminalSessionStatus;
    created_at: string;
    updated_at: string;
    last_command_at: string | null;
    current_job_id: string | null;
  }): TerminalSession {
    return {
      id: row.id,
      workspaceId: row.workspace_id,
      projectId: row.project_id,
      title: row.title,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      lastCommandAt: row.last_command_at,
      currentJobId: row.current_job_id,
    };
  }

  private mapJob(row: {
    id: string;
    workspace_id: string;
    project_id: string | null;
    chat_session_id: string | null;
    terminal_session_id: string | null;
    type: JobType;
    status: JobStatus;
    approval_state: ApprovalState;
    command: string | null;
    provider_id: ProviderId | null;
    model_id: string | null;
    requested_by: string;
    payload: unknown;
    created_at: string;
    updated_at: string;
    started_at: string | null;
    finished_at: string | null;
    lease_owner: string | null;
    lease_expires_at: string | null;
    last_heartbeat_at: string | null;
    attempt_count: number;
    error_code: string | null;
    error_message: string | null;
  }): Job {
    return {
      id: row.id,
      workspaceId: row.workspace_id,
      projectId: row.project_id,
      chatSessionId: row.chat_session_id,
      terminalSessionId: row.terminal_session_id,
      type: row.type,
      status: row.status,
      approvalState: row.approval_state,
      command: row.command,
      providerId: row.provider_id,
      modelId: row.model_id,
      requestedBy: row.requested_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      leaseOwner: row.lease_owner,
      leaseExpiresAt: row.lease_expires_at,
      lastHeartbeatAt: row.last_heartbeat_at,
      attemptCount: row.attempt_count,
      errorCode: row.error_code,
      errorMessage: row.error_message,
      payload: parseJson(row.payload, {}),
    };
  }

  private mapSession(row: {
    id: string;
    user_id: string;
    device_id: string;
    refresh_token_hash: string;
    created_at: string;
    expires_at: string;
    last_seen_at: string;
    revoked_at: string | null;
    step_up_until: string | null;
    last_ip: string | null;
    last_user_agent: string | null;
    risk_score: number;
  }): SessionRecord {
    return {
      id: row.id,
      userId: row.user_id,
      deviceId: row.device_id,
      refreshTokenHash: row.refresh_token_hash,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      lastSeenAt: row.last_seen_at,
      revokedAt: row.revoked_at,
      stepUpUntil: row.step_up_until,
      lastIp: row.last_ip,
      lastUserAgent: row.last_user_agent,
      riskScore: row.risk_score,
    };
  }

  private mapNotificationDevice(row: {
    id: string;
    user_id: string;
    device_id: string;
    workspace_id: string | null;
    platform: NotificationDevice["platform"];
    push_token_hint: string;
    app_version: string | null;
    locale: string | null;
    created_at: string;
    updated_at: string;
    last_seen_at: string;
    revoked_at: string | null;
  }): NotificationDevice {
    return {
      id: row.id,
      userId: row.user_id,
      deviceId: row.device_id,
      workspaceId: row.workspace_id,
      platform: row.platform,
      pushTokenHint: row.push_token_hint,
      appVersion: row.app_version,
      locale: row.locale,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      lastSeenAt: row.last_seen_at,
      revokedAt: row.revoked_at,
    };
  }

  private mapNotificationDelivery(row: {
    id: string;
    notification_id: string;
    workspace_id: string;
    user_id: string;
    device_id: string;
    status: NotificationDeliveryStatus;
    attempt_count: number;
    last_attempt_at: string | null;
    delivered_at: string | null;
    skipped_at: string | null;
    last_error: string | null;
    last_response: unknown;
    created_at: string;
    updated_at: string;
  }): NotificationDelivery {
    return {
      id: row.id,
      notificationId: row.notification_id,
      workspaceId: row.workspace_id,
      userId: row.user_id,
      deviceId: row.device_id,
      status: row.status,
      attemptCount: row.attempt_count,
      lastAttemptAt: row.last_attempt_at,
      deliveredAt: row.delivered_at,
      skippedAt: row.skipped_at,
      lastError: row.last_error,
      lastResponse: parseJson(row.last_response, {}),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private mapNotificationDeliveryClaim(row: {
    attempt?: {
      delivery_id: string;
      error_message: string | null;
      finished_at: string | null;
      id: string;
      notification_id: string;
      outcome: NotificationDeliveryAttemptStatus;
      provider: NotificationDeliveryAttemptRecord["provider"];
      request_id: string | null;
      response: unknown;
      started_at: string;
      user_id: string;
      workspace_id: string;
      device_id: string;
    };
    delivery: {
      id: string;
      notification_id: string;
      workspace_id: string;
      user_id: string;
      device_id: string;
      status: NotificationDeliveryStatus;
      attempt_count: number;
      last_attempt_at: string | null;
      delivered_at: string | null;
      skipped_at: string | null;
      last_error: string | null;
      last_response: unknown;
      created_at: string;
      updated_at: string;
    };
    notification: {
      notification_id: string;
      title: string;
      body: string;
      kind: Notification["kind"];
      entity_type: Notification["entityType"];
      entity_id: string;
      read_at: string | null;
      notification_created_at: string;
      notification_payload: unknown;
    };
    device: {
      device_row_id: string;
      user_id: string;
      device_id: string;
      device_workspace_id: string | null;
      platform: NotificationDevice["platform"];
      push_token_ciphertext: string;
      push_token_hint: string;
      app_version: string | null;
      locale: string | null;
      device_created_at: string;
      device_updated_at: string;
      last_seen_at: string;
      revoked_at: string | null;
    };
  }): NotificationDeliveryClaim {
    return {
      ...(row.attempt ? { attempt: this.mapNotificationDeliveryAttempt(row.attempt) } : {}),
      delivery: this.mapNotificationDelivery(row.delivery),
      notification: {
        id: row.notification.notification_id,
        workspaceId: row.delivery.workspace_id,
        userId: row.delivery.user_id,
        title: row.notification.title,
        body: row.notification.body,
        kind: row.notification.kind,
        entityType: row.notification.entity_type,
        entityId: row.notification.entity_id,
        readAt: row.notification.read_at,
        createdAt: row.notification.notification_created_at,
        payload: parseJson(row.notification.notification_payload, {}),
      },
      device: {
        id: row.device.device_row_id,
        userId: row.device.user_id,
        deviceId: row.device.device_id,
        workspaceId: row.device.device_workspace_id,
        platform: row.device.platform,
        pushTokenCiphertext: row.device.push_token_ciphertext,
        pushTokenHint: row.device.push_token_hint,
        appVersion: row.device.app_version,
        locale: row.device.locale,
        createdAt: row.device.device_created_at,
        updatedAt: row.device.device_updated_at,
        lastSeenAt: row.device.last_seen_at,
        revokedAt: row.device.revoked_at,
      },
    };
  }

  private mapNotificationDeliveryAttempt(row: {
    delivery_id: string;
    error_message: string | null;
    finished_at: string | null;
    id: string;
    notification_id: string;
    outcome: NotificationDeliveryAttemptStatus;
    provider: NotificationDeliveryAttemptRecord["provider"];
    request_id: string | null;
    response: unknown;
    started_at: string;
    user_id: string;
    workspace_id: string;
    device_id: string;
  }): NotificationDeliveryAttempt {
    return {
      deliveryId: row.delivery_id,
      errorMessage: row.error_message,
      finishedAt: row.finished_at,
      id: row.id,
      notificationId: row.notification_id,
      outcome: row.outcome,
      provider: row.provider,
      requestId: row.request_id,
      response: parseJson(row.response, {}),
      startedAt: row.started_at,
      userId: row.user_id,
      workspaceId: row.workspace_id,
      deviceId: row.device_id,
    };
  }

  private mapNotificationDeliveryHistory(row: NotificationDeliveryHistoryRecord) {
    return {
      attempts: row.attempts,
      delivery: row.delivery,
      device: row.device,
      notification: row.notification,
    };
  }
}
