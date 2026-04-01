import { describe, expect, it } from "vitest";
import {
  getActivationItemTone,
  getActivationProviderLabel,
  getActivationStatusLabel,
  getActivationStatusTone,
  getArtifactStoreLabel,
  getDatabaseConnectivityDescription,
  getDatabaseConnectivityLabel,
  getExecutionAdapterLabel,
  getExecutionExecutorLabel,
  getExecutionPostureLabel,
  getExecutionPostureTone,
  getImageReferenceModeLabel,
  getLiveProviderTrafficLabel,
  getLiveProviderTrafficTone,
  getRealtimeStatusDescription,
  getRealtimeStatusLabel,
  getRealtimeStatusTone,
  getRiskEventAcknowledgementLabel,
  getRiskEventStatusLabel,
  getRiskEventStatusTone,
  getRunErrorLabel,
  getWorkerVpcEgressLabel,
  getWorkerModeLabel,
} from "./execution-posture";

describe("execution posture helpers", () => {
  it("labels execution posture states for mobile UX", () => {
    expect(getExecutionPostureLabel()).toBe("checking");
    expect(
      getExecutionPostureLabel({
        adapterKind: "managed_vendor",
        allowlistEgressSupported: true,
        executorKind: "managed_vendor",
        postSpawnInputSupported: false,
        ptySupported: false,
        remoteServiceConfigured: true,
      }),
    ).toBe("isolated sandbox");
    expect(
      getExecutionPostureLabel({
        adapterKind: "managed_vendor",
        allowlistEgressSupported: false,
        executorKind: "local_process",
        postSpawnInputSupported: true,
        ptySupported: false,
        remoteServiceConfigured: true,
      }),
    ).toBe("remote service");
    expect(
      getExecutionPostureLabel({
        adapterKind: "local_process",
        allowlistEgressSupported: false,
        executorKind: "local_process",
        postSpawnInputSupported: false,
        ptySupported: false,
        remoteServiceConfigured: false,
      }),
    ).toBe("local fallback");
  });

  it("formats infrastructure labels into mobile-safe copy", () => {
    expect(getExecutionAdapterLabel("managed_vendor")).toBe("Remote sandbox adapter");
    expect(getExecutionExecutorLabel("local_process")).toBe("Control-plane host");
    expect(getWorkerModeLabel("external")).toBe("External worker");
    expect(getArtifactStoreLabel("gcs")).toBe("Cloud artifacts");
    expect(getDatabaseConnectivityLabel({ connectivityMode: "private_ip", driver: "postgres", remote: true })).toBe(
      "Private VPC Postgres",
    );
    expect(
      getDatabaseConnectivityDescription({ connectivityMode: "connector", driver: "postgres", remote: true }),
    ).toContain("connector socket path");
    expect(getWorkerVpcEgressLabel(false, "private-ranges-only")).toBe("direct internet");
    expect(getWorkerVpcEgressLabel(true, "all-traffic")).toBe("VPC all traffic");
    expect(getImageReferenceModeLabel("digest")).toBe("Digest pinned");
  });

  it("describes realtime sync posture", () => {
    expect(getRealtimeStatusLabel("reconnecting")).toBe("reconnecting");
    expect(getRealtimeStatusTone("offline")).toBe("danger");
    expect(getRealtimeStatusDescription("offline")).toContain("offline");
  });

  it("maps execution failure codes into short labels", () => {
    expect(getRunErrorLabel("adapter_unavailable", "failed")).toBe("Remote adapter unavailable");
    expect(getRunErrorLabel("network_unavailable", "failed")).toBe("Egress unsupported");
    expect(getRunErrorLabel("sandbox_interrupted", "failed")).toBe("Sandbox interrupted");
    expect(getRunErrorLabel(null, "canceling")).toBe("Cancel requested");
    expect(getRunErrorLabel(null, "canceled")).toBe("Canceled");
  });

  it("assigns posture tones consistently", () => {
    expect(getExecutionPostureTone()).toBe("warning");
    expect(
      getExecutionPostureTone({
        adapterKind: "managed_vendor",
        allowlistEgressSupported: true,
        executorKind: "managed_vendor",
        postSpawnInputSupported: false,
        ptySupported: false,
        remoteServiceConfigured: true,
      }),
    ).toBe("success");
    expect(
      getExecutionPostureTone({
        adapterKind: "managed_vendor",
        allowlistEgressSupported: false,
        executorKind: "local_process",
        postSpawnInputSupported: true,
        ptySupported: false,
        remoteServiceConfigured: true,
      }),
    ).toBe("warning");
  });

  it("summarizes live provider rollout posture", () => {
    expect(
      getLiveProviderTrafficLabel({
        ready: false,
        reasonCode: "cloud_nat_missing",
        service: "worker",
        summary: "Cloud NAT is missing.",
        useVpcConnector: true,
        vpcEgress: "all-traffic",
      }),
    ).toBe("Cloud NAT required");
    expect(
      getLiveProviderTrafficTone({
        ready: true,
        reasonCode: "direct_egress",
        service: "api",
        summary: "Direct internet remains available.",
        useVpcConnector: false,
        vpcEgress: "private-ranges-only",
      }),
    ).toBe("success");
  });

  it("labels activation readiness and provider rows", () => {
    expect(getActivationStatusLabel()).toBe("Checking activation");
    expect(getActivationStatusTone()).toBe("warning");
    expect(
      getActivationStatusLabel({
        blockers: [],
        liveCallableProviderCount: 2,
        liveReady: true,
        managedProviderCount: 1,
        providers: [],
        riskSummary: {
          blockingActions: 0,
          criticalCount: 0,
          highOrHigherCount: 0,
          latestAt: null,
          windowHours: 24,
        },
        warnings: [{ code: "recent_risk_events", summary: "Review recent risk events." }],
        workspaceByokProviderCount: 1,
      }),
    ).toBe("Ready with review");
    expect(getActivationItemTone("blocker")).toBe("danger");
    expect(getActivationProviderLabel("gemini")).toBe("Gemini");
  });

  it("summarizes risk event status and acknowledgement metadata", () => {
    expect(getRiskEventStatusLabel()).toBe("Open");
    expect(getRiskEventStatusTone()).toBe("warning");
    expect(getRiskEventStatusLabel("acknowledged")).toBe("Acknowledged");
    expect(getRiskEventStatusTone("resolved")).toBe("success");
    expect(
      getRiskEventAcknowledgementLabel({
        acknowledgedAt: "2026-03-31T00:00:00.000Z",
        acknowledgedByUserId: "user_1",
        resolvedAt: null,
        resolvedByUserId: null,
        resolutionNote: "Confirmed safe to continue.",
        status: "acknowledged",
      }),
    ).toContain("Confirmed safe to continue.");
    expect(
      getRiskEventAcknowledgementLabel({
        acknowledgedAt: "2026-03-31T00:00:00.000Z",
        acknowledgedByUserId: "user_1",
        resolvedAt: "2026-03-31T00:05:00.000Z",
        resolvedByUserId: "user_2",
        resolutionNote: "False positive confirmed.",
        status: "resolved",
      }),
    ).toContain("Resolved with note");
  });
});
