import { createHash, randomUUID } from "node:crypto";
import type { FlaudeStore } from "@flaude/db";
import {
  buildCloudServicePackage,
  buildStaticPreview,
  createDenyAllExecutionPolicy,
  createDeployArtifact,
  executeSandboxCommand,
  type ExecutionConfig,
  type RemoteExecutionLifecycleUpdate,
  type SandboxExecutionPolicy,
} from "@flaude/execution";
import type { AuditContext, RemoteExecutionJournal } from "@flaude/contracts";
import {
  estimateBuildUsage,
  estimateDeployUsage,
  getConversationModeHistoryLimit,
  getConversationModeSummaryLookback,
  settleTerminalCommandUsage,
  streamChatResponse,
  type RuntimeProviderConfig,
} from "@flaude/runtime";
import { decryptSecret } from "@flaude/security";
import type { ArtifactStore } from "@flaude/storage";

type OrchestratorConfig = {
  artifactStore: ArtifactStore;
  store: FlaudeStore;
  runtimeConfig: RuntimeProviderConfig;
  executionConfig: ExecutionConfig;
  encryptionSecret: string;
  pollIntervalMs?: number;
  previewBasePath?: string;
  workerId?: string;
  jobLeaseDurationMs?: number;
  jobLeaseHeartbeatMs?: number;
};

type WorkerLoop = {
  stop: () => Promise<void>;
};

type JobSummary = {
  payload: Record<string, unknown>;
};

type ClaimedJobContext = {
  attemptCount: number;
  leaseOwner: string;
};

type NormalizedJobControlPayload = {
  cancelRequestedAt: string | null;
  remoteExecution: RemoteExecutionJournal | null;
};

type StoredJob = NonNullable<Awaited<ReturnType<FlaudeStore["getJob"]>>>;

const MAX_STREAMED_OUTPUT_EVENTS = 200;

function getExecutionPolicyFromPayload(payload: Record<string, unknown>): SandboxExecutionPolicy {
  const rawPolicy = payload.executionPolicy;
  if (!rawPolicy || typeof rawPolicy !== "object") {
    return createDenyAllExecutionPolicy("job_default_deny_all");
  }

  const policyRecord = rawPolicy as {
    egress?: {
      allowedHosts?: unknown;
      mode?: unknown;
      reason?: unknown;
    };
  };
  const rawEgress = policyRecord.egress;

  return {
    egress: {
      allowedHosts: Array.isArray(rawEgress?.allowedHosts)
        ? rawEgress.allowedHosts.filter((host): host is string => typeof host === "string")
        : [],
      mode: rawEgress?.mode === "allowlist" ? "allowlist" : "deny_all",
      reason: typeof rawEgress?.reason === "string" ? rawEgress.reason : "job_default_deny_all",
    },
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

function getJobAuditContext(job: StoredJob): AuditContext {
  const stored = getAuditContextFromPayload(job.payload);
  const usageEntryId = typeof job.payload.usageEntryId === "string" ? job.payload.usageEntryId : stored.usageEntryId;
  return buildAuditContext({
    ...stored,
    userId: stored.userId ?? job.requestedBy,
    projectId: job.projectId ?? stored.projectId ?? null,
    jobId: job.id,
    chatSessionId: job.chatSessionId ?? stored.chatSessionId ?? null,
    terminalSessionId: job.terminalSessionId ?? stored.terminalSessionId ?? null,
    usageEntryId: usageEntryId ?? null,
  });
}

function buildPolicyBlockedAggregationKey(job: StoredJob, reason: string) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        kind: "policy_blocked",
        projectId: job.projectId ?? null,
        reason,
        terminalSessionId: job.terminalSessionId ?? null,
      }),
    )
    .digest("hex");
}

function createOutputEventLimiter(limit = MAX_STREAMED_OUTPUT_EVENTS) {
  let emitted = 0;
  let suppressed = false;

  return {
    getSummary() {
      return {
        emitted,
        suppressed,
      };
    },
    async push(line: string, emit: (nextLine: string) => Promise<void>) {
      if (emitted < limit) {
        emitted += 1;
        await emit(line);
        return;
      }

      if (suppressed) {
        return;
      }

      suppressed = true;
      emitted += 1;
      await emit(`[output suppressed after ${String(limit)} lines to protect session stability]`);
    },
  };
}

async function appendJobEvent(
  store: FlaudeStore,
  job: StoredJob,
  input: {
    entityType: "chat_session" | "job" | "notification" | "terminal_session";
    entityId: string;
    eventType: Awaited<ReturnType<FlaudeStore["appendEvent"]>>["eventType"];
    auditContext?: Partial<AuditContext>;
    payload?: Record<string, unknown>;
  },
) {
  return store.appendEvent({
    workspaceId: job.workspaceId,
    entityType: input.entityType,
    entityId: input.entityId,
    eventType: input.eventType,
    auditContext: buildAuditContext({
      ...getJobAuditContext(job),
      ...(input.auditContext ?? {}),
    }),
    payload: input.payload,
  });
}

export function startWorkerLoop(config: OrchestratorConfig): WorkerLoop {
  const workerId = config.workerId ?? `worker_${randomUUID()}`;
  let stopped = false;
  let active = false;
  let currentTick: Promise<void> | null = null;
  let nextTickTimer: ReturnType<typeof setTimeout> | null = null;

  const launchTick = () => {
    void tick().catch(() => undefined);
  };

  const tick = async () => {
    if (stopped || active) {
      return;
    }

    active = true;
    currentTick = (async () => {
      try {
        while (!stopped) {
          const processed = await processNextJob({
            ...config,
            workerId,
          });
          if (!processed) {
            break;
          }
        }
      } finally {
        active = false;
        currentTick = null;
      }
    })();

    await currentTick;

    if (!stopped) {
      nextTickTimer = setTimeout(() => {
        nextTickTimer = null;
        launchTick();
      }, config.pollIntervalMs ?? 1000);
      nextTickTimer.unref?.();
    }
  };

  launchTick();

  return {
    stop: async () => {
      stopped = true;
      if (nextTickTimer) {
        clearTimeout(nextTickTimer);
        nextTickTimer = null;
      }
      await currentTick?.catch(() => undefined);
    },
  };
}

export async function processNextJob(config: OrchestratorConfig) {
  const workerId = config.workerId ?? "worker_default";
  const jobLeaseDurationMs = config.jobLeaseDurationMs ?? 15_000;
  const jobLeaseHeartbeatMs = Math.max(
    1_000,
    Math.min(config.jobLeaseHeartbeatMs ?? Math.floor(jobLeaseDurationMs / 3), jobLeaseDurationMs - 1_000),
  );
  const claimed = await config.store.claimNextRunnableJob(workerId, jobLeaseDurationMs);
  if (!claimed) {
    return false;
  }
  const { claimedFromStatus, job } = claimed;
  const claimContext: ClaimedJobContext = {
    attemptCount: job.attemptCount,
    leaseOwner: workerId,
  };

  const leaseHeartbeat = startJobLeaseHeartbeat(
    config.store,
    job.id,
    claimContext.leaseOwner,
    claimContext.attemptCount,
    jobLeaseDurationMs,
    jobLeaseHeartbeatMs,
  );

  try {
    await appendJobEvent(
      config.store,
      job,
      claimedFromStatus === "queued"
        ? {
            entityType: "job",
            entityId: job.id,
            eventType: "job.started",
            payload: {
              attemptCount: job.attemptCount,
              leaseOwner: job.leaseOwner,
              type: job.type,
            },
          }
        : {
            entityType: "job",
            entityId: job.id,
            eventType: "job.updated",
            payload: {
              attemptCount: job.attemptCount,
              leaseOwner: job.leaseOwner,
              recovered: true,
              status: job.status,
              type: job.type,
            },
          },
    );

    let summary: JobSummary | null = null;

    switch (job.type) {
      case "chat_turn":
        summary = await handleChatJob(config, job);
        break;
      case "sandbox_command":
        summary = await handleCommandJob(config, job, claimContext);
        break;
      case "build":
        summary = await handleBuildJob(config, job, false);
        break;
      case "deploy":
        summary = await handleBuildJob(config, job, true);
        break;
      default:
        throw Object.assign(new Error(`Unsupported job type '${job.type}'.`), { code: "stale_state" });
    }

    const latestJob = await config.store.getJob(job.id);
    if (latestJob?.status === "canceled") {
      if (job.type === "sandbox_command" && job.terminalSessionId) {
        await releaseTerminalSessionIfOwnedByJob(
          config.store,
          job.terminalSessionId,
          job.id,
          latestJob.finishedAt ?? latestJob.updatedAt,
        );
        await appendJobEvent(config.store, job, {
          entityType: "terminal_session",
          entityId: job.terminalSessionId,
          eventType: "terminal.command_finished",
          auditContext: {
            terminalSessionId: job.terminalSessionId,
          },
          payload: {
            jobId: job.id,
            status: latestJob.status,
          },
        });
      }
      return true;
    }

    const completed = await config.store.updateClaimedJob(job.id, claimContext.leaseOwner, claimContext.attemptCount, {
      errorCode: null,
      errorMessage: null,
      finishedAt: new Date().toISOString(),
      leaseExpiresAt: null,
      leaseOwner: null,
      payload: summary?.payload,
      status: "succeeded",
    });
    if (!completed) {
      return true;
    }

    if (job.type === "sandbox_command" && job.terminalSessionId) {
      const releasedSession = await releaseTerminalSessionIfOwnedByJob(
        config.store,
        job.terminalSessionId,
        job.id,
        completed.finishedAt ?? completed.updatedAt,
      );
      await appendJobEvent(config.store, job, {
        entityType: "terminal_session",
        entityId: job.terminalSessionId,
        eventType: "terminal.command_finished",
        auditContext: {
          terminalSessionId: job.terminalSessionId,
        },
        payload: {
          jobId: job.id,
          status: completed.status,
        },
      });
      if (releasedSession) {
        await appendJobEvent(config.store, job, {
          entityType: "terminal_session",
          entityId: job.terminalSessionId,
          eventType: "terminal.session_updated",
          auditContext: {
            terminalSessionId: job.terminalSessionId,
          },
          payload: {
            currentJobId: releasedSession.currentJobId,
            status: releasedSession.status,
          },
        });
      }
    }

    await appendJobEvent(config.store, job, {
      entityType: "job",
      entityId: job.id,
      eventType: "job.updated",
      payload: {
        status: "succeeded",
        type: job.type,
        ...(summary?.payload ?? {}),
      },
    });

    await appendJobEvent(config.store, job, {
      entityType: "job",
      entityId: job.id,
      eventType: "job.completed",
      payload: { type: job.type },
    });

    await config.store.createNotification({
      workspaceId: job.workspaceId,
      userId: job.requestedBy,
      title: `${capitalize(job.type)} completed`,
      body: buildNotificationBody(job.type),
      kind: "job",
      entityType: "job",
      entityId: job.id,
      payload: buildJobNotificationPayload(job),
    });

    return true;
  } catch (error) {
    const code = getErrorCode(error);
    const message = error instanceof Error ? error.message : "Unknown job failure.";
    const status =
      code === "policy_blocked"
        ? "blocked_by_policy"
        : code === "timed_out"
          ? "timed_out"
          : code === "job_canceled"
            ? "canceled"
            : "failed";

    const failed = await config.store.updateClaimedJob(job.id, claimContext.leaseOwner, claimContext.attemptCount, {
      errorCode: code,
      errorMessage: message,
      finishedAt: new Date().toISOString(),
      leaseExpiresAt: null,
      leaseOwner: null,
      status,
    });
    if (!failed) {
      return true;
    }

    if (job.type === "sandbox_command" && job.terminalSessionId) {
      const releasedSession = await releaseTerminalSessionIfOwnedByJob(
        config.store,
        job.terminalSessionId,
        job.id,
        failed.finishedAt ?? failed.updatedAt,
      );
      await appendJobEvent(config.store, job, {
        entityType: "terminal_session",
        entityId: job.terminalSessionId,
        eventType: "terminal.command_finished",
        auditContext: {
          terminalSessionId: job.terminalSessionId,
        },
        payload: {
          code,
          jobId: job.id,
          status,
        },
      });
      if (releasedSession) {
        await appendJobEvent(config.store, job, {
          entityType: "terminal_session",
          entityId: job.terminalSessionId,
          eventType: "terminal.session_updated",
          auditContext: {
            terminalSessionId: job.terminalSessionId,
          },
          payload: {
            currentJobId: releasedSession.currentJobId,
            status: releasedSession.status,
          },
        });
      }
    }

    await appendJobEvent(config.store, job, {
      entityType: "job",
      entityId: job.id,
      eventType: "job.updated",
      payload: {
        code,
        message,
        status,
        type: job.type,
      },
    });

    await appendJobEvent(config.store, job, {
      entityType: "job",
      entityId: job.id,
      eventType: code === "policy_blocked" ? "policy.blocked" : code === "job_canceled" ? "job.canceled" : "job.failed",
      payload: { code, message, status },
    });

    if (code === "policy_blocked") {
      await config.store.createOrMergeRiskEvent({
        aggregationKey: buildPolicyBlockedAggregationKey(job, message),
        workspaceId: job.workspaceId,
        userId: job.requestedBy,
        jobId: job.id,
        severity: "high",
        score: 80,
        reason: message,
        action: "block",
        payload: {
          kind: "policy_blocked",
          auditContext: getJobAuditContext(job),
        },
      });
    }

    await config.store.createNotification({
      workspaceId: job.workspaceId,
      userId: job.requestedBy,
      title: code === "job_canceled" ? `${capitalize(job.type)} canceled` : `${capitalize(job.type)} failed`,
      body: code === "job_canceled" ? "The job was canceled before completion." : message,
      kind: code === "policy_blocked" ? "policy" : "job",
      entityType: "job",
      entityId: job.id,
      payload: {
        ...buildJobNotificationPayload(job),
        code,
      },
    });

    return true;
  } finally {
    leaseHeartbeat.stop();
  }
}

async function handleChatJob(
  config: OrchestratorConfig,
  job: Awaited<ReturnType<FlaudeStore["getJob"]>> extends infer T ? NonNullable<T> : never,
): Promise<JobSummary> {
  if (!job.chatSessionId) {
    throw Object.assign(new Error("Chat job is missing a chat session."), { code: "stale_state" });
  }

  const chatSession = await config.store.getChatSession(job.chatSessionId);
  const workspace = await config.store.getWorkspaceById(job.workspaceId);
  const project = job.projectId ? await config.store.getProject(job.projectId) : null;
  if (!chatSession || !workspace) {
    throw Object.assign(new Error("Chat job lost its session or workspace state."), { code: "stale_state" });
  }

  const historyLimit = getConversationModeHistoryLimit(chatSession.conversationMode);
  const historyLookback = getConversationModeSummaryLookback(chatSession.conversationMode);
  const messages = await config.store.listRecentChatMessages(chatSession.id, historyLimit + historyLookback);
  const prompt = String(job.payload.prompt ?? "");
  const providerId = job.providerId ?? chatSession.providerId;
  const workspaceProviderKeyRecord =
    providerId === "mock" ? null : await config.store.getProviderKey(job.workspaceId, providerId);

  const result = await streamChatResponse(
    {
      conversationMode:
        job.payload.conversationMode === "fast" ? "fast" : chatSession.conversationMode,
      providerId,
      modelId: job.modelId ?? chatSession.modelId,
      prompt,
      history: messages,
      workspaceName: workspace.name,
      projectName: project?.name ?? null,
    },
    config.runtimeConfig,
    async (chunk) => {
      await appendJobEvent(config.store, job, {
        entityType: "chat_session",
        entityId: chatSession.id,
        eventType: "chat.delta",
        auditContext: {
          chatSessionId: chatSession.id,
        },
        payload: {
          jobId: job.id,
          delta: chunk,
        },
      });
    },
    {
      workspaceProviderKey: workspaceProviderKeyRecord
        ? decryptSecret(workspaceProviderKeyRecord.secretCiphertext, config.encryptionSecret)
        : null,
    },
  );

  const message = await config.store.createMessage(chatSession.id, "assistant", result.content, {
    jobId: job.id,
    modelId: job.modelId,
    providerId: job.providerId,
  });

  await appendJobEvent(config.store, job, {
    entityType: "chat_session",
    entityId: chatSession.id,
    eventType: "chat.completed",
    auditContext: {
      chatSessionId: chatSession.id,
    },
    payload: {
      jobId: job.id,
      messageId: message.id,
      content: result.content,
    },
  });

  const usageEntryId = String(job.payload.usageEntryId ?? "");
  if (usageEntryId) {
    await config.store.settleUsageEntry(
      usageEntryId,
      result.usage.actualTotalTokens,
      result.usage.actualCostCents,
      "settled",
      {
        actualInputTokens: result.usage.actualInputTokens,
        actualOutputTokens: result.usage.actualOutputTokens,
        estimateConfidence: result.usage.estimateConfidence,
        providerRequestId: result.usage.providerRequestId,
        settlementSource: result.usage.settlementSource,
      },
    );

    await appendJobEvent(config.store, job, {
      entityType: "job",
      entityId: job.id,
      eventType: "usage.updated",
      payload: {
        actualCostCents: result.usage.actualCostCents,
        actualTokens: result.usage.actualTotalTokens,
        providerRequestId: result.usage.providerRequestId,
        usageEntryId,
      },
    });
  }

  return {
    payload: {
      actualCostCents: result.usage.actualCostCents,
      actualTokens: result.usage.actualTotalTokens,
      messageId: message.id,
      usageEntryId: usageEntryId || null,
    },
  };
}

async function handleCommandJob(
  config: OrchestratorConfig,
  job: Awaited<ReturnType<FlaudeStore["getJob"]>> extends infer T ? NonNullable<T> : never,
  claimContext: ClaimedJobContext,
): Promise<JobSummary> {
  const project = job.projectId ? await config.store.getProject(job.projectId) : null;
  const files = project ? await config.store.listProjectFiles(project.id) : [];
  const executionPolicy = getExecutionPolicyFromPayload(job.payload);
  const control = getJobControlPayload(job.payload);
  const usageEntryId = String(job.payload.usageEntryId ?? "");
  const outputLimiter = createOutputEventLimiter();

  if (job.attemptCount > 1 && !control.remoteExecution) {
    throw Object.assign(
      new Error("Worker restarted before the sandbox execution handle could be persisted safely."),
      { code: "stale_state" },
    );
  }

  if (control.cancelRequestedAt && !control.remoteExecution) {
    if (usageEntryId) {
      await config.store.settleUsageEntry(usageEntryId, 0, 0, "reversed", {
        settlementSource: "canceled",
      });
    }

    throw Object.assign(new Error("Run canceled by user."), { code: "job_canceled" });
  }

  const startedAt = Date.now();
  const result = await executeSandboxCommand(
    config.executionConfig,
    {
      workspaceId: job.workspaceId,
      jobId: job.id,
      command: job.command ?? "",
      executionPolicy,
      project,
      files,
    },
    async (line) => {
      await outputLimiter.push(line, async (nextLine) => {
        await appendJobEvent(config.store, job, {
          entityType: "job",
          entityId: job.id,
          eventType: "run.log",
          payload: { line: nextLine },
        });
        if (job.terminalSessionId) {
          await appendJobEvent(config.store, job, {
            entityType: "terminal_session",
            entityId: job.terminalSessionId,
            eventType: "terminal.output",
            auditContext: {
              terminalSessionId: job.terminalSessionId,
            },
            payload: {
              jobId: job.id,
              line: nextLine,
            },
          });
        }
      });
    },
    async () => isJobCancelRequested(await config.store.getJob(job.id)),
    {
      lifecycle: {
        onAccepted: async (journal) => {
          await persistJobRemoteExecution(config.store, job.id, claimContext, journal, control.cancelRequestedAt ?? null);
        },
        onCancelSent: async (update) => {
          await persistJobRemoteExecution(config.store, job.id, claimContext, update, control.cancelRequestedAt ?? null);
        },
        onPoll: async (update) => {
          await persistJobRemoteExecution(config.store, job.id, claimContext, update, control.cancelRequestedAt ?? null);
        },
      },
      resumeRemoteExecution: control.remoteExecution
        ? {
            cancelDispatchedAt: control.remoteExecution.cancelDispatchedAt,
            cursor: control.remoteExecution.cursor,
            executionId: control.remoteExecution.executionId,
          }
        : null,
    },
  );

  if (result.canceled) {
    if (usageEntryId) {
      await config.store.settleUsageEntry(usageEntryId, 0, 0, "reversed", {
        settlementSource: "canceled",
      });
    }

    throw Object.assign(new Error("Run canceled by user."), { code: "job_canceled" });
  }

  if (result.timedOut) {
    throw Object.assign(new Error("Command exceeded wall-time budget."), { code: "timed_out" });
  }

  if (result.exitCode !== 0) {
    throw Object.assign(new Error(`Command exited with status ${result.exitCode}.`), { code: "sandbox_failed" });
  }

  const settledUsage = settleTerminalCommandUsage(job.command ?? "", Date.now() - startedAt);
  if (usageEntryId) {
    await config.store.settleUsageEntry(
      usageEntryId,
      settledUsage.actualTokens,
      settledUsage.actualCostCents,
      "settled",
      {
        billingBasis: settledUsage.billingBasis,
        meterKind: settledUsage.meterKind,
        pricingVersion: settledUsage.pricingVersion,
        settlementSource: "execution_measured",
      },
    );
  }

  return {
    payload: {
      adapterKind: result.adapterKind,
      cleanupStatus: result.cleanupStatus,
      durationMs: result.durationMs,
      executionPolicy: result.executionPolicy,
      exitCode: result.exitCode,
      logBytes: result.logBytes,
      manifestPath: result.manifestPath,
      outputEventsEmitted: outputLimiter.getSummary().emitted,
      outputSuppressed: outputLimiter.getSummary().suppressed,
      remoteExecution: getJobControlPayload((await config.store.getJob(job.id))?.payload ?? {}).remoteExecution,
      timedOut: result.timedOut,
      truncated: result.truncated,
      usageEntryId: usageEntryId || null,
      workspaceDir: result.workingDirectory,
    },
  };
}

async function handleBuildJob(
  config: OrchestratorConfig,
  job: Awaited<ReturnType<FlaudeStore["getJob"]>> extends infer T ? NonNullable<T> : never,
  deploy: boolean,
): Promise<JobSummary> {
  const project = job.projectId ? await config.store.getProject(job.projectId) : null;
  if (!project) {
    throw Object.assign(new Error("Build or deploy job is missing a project."), { code: "stale_state" });
  }

  const files = await config.store.listProjectFiles(project.id);
  const build =
    project.type === "cloud-service"
      ? await buildCloudServicePackage(
          config.executionConfig,
          job.workspaceId,
          job.id,
          project,
          files,
          async (line) => {
            await appendJobEvent(config.store, job, {
              entityType: "job",
              entityId: job.id,
              eventType: "run.log",
              payload: { line },
            });
          },
        )
      : await buildStaticPreview(
          config.executionConfig,
          job.workspaceId,
          job.id,
          project,
          files,
          async (line) => {
            await appendJobEvent(config.store, job, {
              entityType: "job",
              entityId: job.id,
              eventType: "run.log",
              payload: { line },
            });
          },
        );

  const artifact = deploy
    ? await (async () => {
        const deployed = await createDeployArtifact(
          config.executionConfig,
          job.workspaceId,
          job.id,
          build.buildDirectory,
          project,
        );
        const buildManifest = await config.artifactStore.putFile(
          `workspaces/${job.workspaceId}/projects/${project.id}/jobs/${job.id}/build/artifact-manifest.json`,
          build.manifestPath,
          "application/json",
        );
        const deployEntryKey = `workspaces/${job.workspaceId}/projects/${project.id}/jobs/${job.id}/deploy/${deployed.entryFile}`;
        const deployManifest = await config.artifactStore.putFile(
          `workspaces/${job.workspaceId}/projects/${project.id}/jobs/${job.id}/deploy/artifact-manifest.json`,
          deployed.manifestPath,
          "application/json",
        );
        const deployedArtifact = await config.artifactStore.putFile(
          deployEntryKey,
          deployed.absolutePath,
          deployed.contentType,
        );
        return config.store.createArtifact({
          workspaceId: job.workspaceId,
          projectId: project.id,
          jobId: job.id,
          kind: "deploy",
          path: deployedArtifact.locator,
          contentType: deployed.contentType,
          sizeBytes: deployedArtifact.sizeBytes,
          expiresAt: null,
          metadata: {
            artifactKey: deployedArtifact.key,
            artifactContentType: deployed.contentType,
            buildManifestPath: buildManifest.locator,
            deployManifestPath: deployManifest.locator,
            entryFile: deployed.entryFile,
            fileCount: build.fileCount,
            relativePath: deployed.relativePath,
            sourceDigest: build.sourceDigest,
          },
        });
      })()
    : await (async () => {
        const buildEntryFile = build.entryFile.split("/").pop() ?? "artifact";
        const buildManifest = await config.artifactStore.putFile(
          `workspaces/${job.workspaceId}/projects/${project.id}/jobs/${job.id}/${build.artifactKind}/artifact-manifest.json`,
          build.manifestPath,
          "application/json",
        );
        const buildArtifact = await config.artifactStore.putFile(
          `workspaces/${job.workspaceId}/projects/${project.id}/jobs/${job.id}/${build.artifactKind}/${buildEntryFile}`,
          build.entryFile,
          build.contentType,
        );
        return config.store.createArtifact({
          workspaceId: job.workspaceId,
          projectId: project.id,
          jobId: job.id,
          kind: build.artifactKind,
          path: buildArtifact.locator,
          contentType: build.contentType,
          sizeBytes: buildArtifact.sizeBytes,
          expiresAt: null,
          metadata: {
            artifactKey: buildArtifact.key,
            artifactContentType: build.contentType,
            buildManifestPath: buildManifest.locator,
            entryFile: buildEntryFile,
            fileCount: build.fileCount,
            sourceDigest: build.sourceDigest,
          },
        });
      })();

  const previewUrl =
    artifact.contentType === "text/html" ? `${config.previewBasePath ?? "/v1"}/artifacts/${artifact.id}/content` : null;
  const artifactManifestPath = deploy
    ? (artifact.metadata as Record<string, unknown>).deployManifestPath
    : build.manifestPath;
  await config.store.updateProjectPreview(project.id, previewUrl);

  await config.store.updateJob(job.id, {
    payload: {
      artifactManifestPath,
      artifactKind: artifact.kind,
      artifactId: artifact.id,
      buildManifestPath: build.manifestPath,
      fileCount: build.fileCount,
      previewUrl,
      projectId: project.id,
      projectType: project.type,
      sourceDigest: build.sourceDigest,
    },
  });

  const usageEntryId = String(job.payload.usageEntryId ?? "");
  if (usageEntryId) {
    const settledUsage = deploy ? estimateDeployUsage(files) : estimateBuildUsage(files);
    await config.store.settleUsageEntry(
      usageEntryId,
      settledUsage.estimateTokens,
      settledUsage.estimateCostCents,
      "settled",
      {
        billingBasis: settledUsage.billingBasis,
        meterKind: settledUsage.meterKind,
        pricingVersion: settledUsage.pricingVersion,
        settlementSource: deploy ? "deploy_fixed" : "build_fixed",
      },
    );
  }

  return {
    payload: {
      artifactId: artifact.id,
      artifactKind: artifact.kind,
      artifactManifestPath,
      bytes: build.bytes,
      fileCount: build.fileCount,
      previewUrl,
      projectId: project.id,
      projectType: project.type,
      sourceDigest: build.sourceDigest,
    },
  };
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1).replaceAll("_", " ");
}

function buildNotificationBody(type: string) {
  switch (type) {
    case "chat_turn":
      return "Your streamed response is ready for review.";
    case "sandbox_command":
      return "Your cloud-side command finished within the current safety policy.";
    case "build":
      return "The latest build artifact is available.";
    case "deploy":
      return "The latest deploy artifact is ready.";
    default:
      return "The requested job finished.";
  }
}

function getErrorCode(error: unknown) {
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string") {
    return error.code;
  }
  return "job_failed";
}

function buildJobNotificationPayload(
  job: Awaited<ReturnType<FlaudeStore["getJob"]>> extends infer T ? NonNullable<T> : never,
) {
  if (job.type === "chat_turn" && job.chatSessionId) {
    return {
      chatSessionId: job.chatSessionId,
      entityId: job.chatSessionId,
      entityType: "chat_session",
      path: `/(tabs)/chat?chatSessionId=${encodeURIComponent(job.chatSessionId)}`,
      screen: "chat",
      projectId: job.projectId ?? undefined,
      workspaceId: job.workspaceId,
    };
  }

  if ((job.type === "build" || job.type === "deploy") && job.projectId) {
    return {
      entityId: job.id,
      entityType: "job",
      path: `/project/${encodeURIComponent(job.projectId)}`,
      projectId: job.projectId,
      screen: "project",
      workspaceId: job.workspaceId,
    };
  }

  if (job.type === "sandbox_command" && job.terminalSessionId) {
    return {
      entityId: job.terminalSessionId,
      entityType: "terminal_session",
      jobId: job.id,
      path: `/(tabs)/terminal?terminalSessionId=${encodeURIComponent(job.terminalSessionId)}&jobId=${encodeURIComponent(job.id)}`,
      projectId: job.projectId ?? undefined,
      screen: "terminal",
      terminalSessionId: job.terminalSessionId,
      workspaceId: job.workspaceId,
    };
  }

  return {
    entityId: job.id,
    entityType: "job",
    jobId: job.id,
    path: `/(tabs)/runs?jobId=${encodeURIComponent(job.id)}`,
    projectId: job.projectId ?? undefined,
    screen: "runs",
    workspaceId: job.workspaceId,
  };
}

function getJobControlPayload(payload: Record<string, unknown>): NormalizedJobControlPayload {
  const rawRemote = payload.remoteExecution;
  const remoteExecution =
    rawRemote && typeof rawRemote === "object" && isRemoteExecutionJournal(rawRemote as Record<string, unknown>)
      ? (rawRemote as RemoteExecutionJournal)
      : null;
  const cancelRequestedAt =
    typeof payload.cancelRequestedAt === "string"
      ? payload.cancelRequestedAt
      : remoteExecution?.cancelRequestedAt ?? null;

  return {
    cancelRequestedAt,
    remoteExecution,
  };
}

function isRemoteExecutionJournal(value: Record<string, unknown>): value is RemoteExecutionJournal {
  return (
    value.adapterKind === "managed_vendor" &&
    (value.cancelDispatchedAt === null || typeof value.cancelDispatchedAt === "string") &&
    (value.cancelRequestedAt === null || typeof value.cancelRequestedAt === "string") &&
    typeof value.executionId === "string" &&
    typeof value.cursor === "number" &&
    (value.executorKind === "local_process" || value.executorKind === "managed_vendor") &&
    (value.remoteStatus === "queued" ||
      value.remoteStatus === "running" ||
      value.remoteStatus === "succeeded" ||
      value.remoteStatus === "failed" ||
      value.remoteStatus === "timed_out" ||
      value.remoteStatus === "canceled") &&
    typeof value.acceptedAt === "string"
  );
}

function isJobCancelRequested(
  job: Awaited<ReturnType<FlaudeStore["getJob"]>> extends infer T ? T : never,
) {
  if (!job) {
    return false;
  }

  return Boolean(getJobControlPayload(job.payload).cancelRequestedAt || job.status === "canceling");
}

async function releaseTerminalSessionIfOwnedByJob(
  store: FlaudeStore,
  terminalSessionId: string,
  jobId: string,
  updatedAt: string,
) {
  return store.updateTerminalSessionIfCurrentJobMatches(terminalSessionId, jobId, {
    currentJobId: null,
    status: "idle",
    updatedAt,
  });
}

async function persistJobRemoteExecution(
  store: FlaudeStore,
  jobId: string,
  claimContext: ClaimedJobContext,
  update: RemoteExecutionJournal | RemoteExecutionLifecycleUpdate,
  fallbackCancelRequestedAt: string | null,
) {
  const patched = await store.patchJobRemoteExecution(
    jobId,
    claimContext.leaseOwner,
    claimContext.attemptCount,
    update,
    fallbackCancelRequestedAt,
  );
  if (!patched) {
    throw Object.assign(new Error("Job lost its remote execution lease before journal persistence."), {
      code: "stale_state",
    });
  }
}

function startJobLeaseHeartbeat(
  store: FlaudeStore,
  jobId: string,
  leaseOwner: string,
  expectedAttemptCount: number,
  leaseDurationMs: number,
  heartbeatMs: number,
) {
  const interval = setInterval(() => {
    void store.renewJobLease(jobId, leaseOwner, expectedAttemptCount, leaseDurationMs).then((renewed) => {
      if (!renewed) {
        clearInterval(interval);
      }
    });
  }, heartbeatMs);
  interval.unref();

  return {
    stop: () => {
      clearInterval(interval);
    },
  };
}
