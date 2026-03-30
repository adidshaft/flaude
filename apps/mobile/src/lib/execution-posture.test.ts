import { describe, expect, it } from "vitest";
import {
  getArtifactStoreLabel,
  getDatabaseConnectivityDescription,
  getDatabaseConnectivityLabel,
  getExecutionAdapterLabel,
  getExecutionExecutorLabel,
  getExecutionPostureLabel,
  getExecutionPostureTone,
  getRealtimeStatusDescription,
  getRealtimeStatusLabel,
  getRealtimeStatusTone,
  getRunErrorLabel,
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
        remoteServiceConfigured: true,
      }),
    ).toBe("remote sandbox");
    expect(
      getExecutionPostureLabel({
        adapterKind: "managed_vendor",
        allowlistEgressSupported: false,
        executorKind: "local_process",
        remoteServiceConfigured: false,
      }),
    ).toBe("remote misconfigured");
    expect(
      getExecutionPostureLabel({
        adapterKind: "local_process",
        allowlistEgressSupported: false,
        executorKind: "local_process",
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
  });

  it("describes realtime sync posture", () => {
    expect(getRealtimeStatusLabel("reconnecting")).toBe("reconnecting");
    expect(getRealtimeStatusTone("offline")).toBe("danger");
    expect(getRealtimeStatusDescription("offline")).toContain("offline");
  });

  it("maps execution failure codes into short labels", () => {
    expect(getRunErrorLabel("adapter_unavailable", "failed")).toBe("Remote adapter unavailable");
    expect(getRunErrorLabel("network_unavailable", "failed")).toBe("Egress unsupported");
    expect(getRunErrorLabel(null, "canceled")).toBe("Canceled");
  });

  it("assigns posture tones consistently", () => {
    expect(getExecutionPostureTone()).toBe("warning");
    expect(
      getExecutionPostureTone({
        adapterKind: "managed_vendor",
        allowlistEgressSupported: true,
        executorKind: "managed_vendor",
        remoteServiceConfigured: true,
      }),
    ).toBe("success");
  });
});
