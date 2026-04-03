#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

ensure_logged_in
require_command curl
require_command node

assert_public_legal_page() {
  local api_url="$1"
  local path="$2"
  local expected_title="$3"
  local page_body

  page_body="$(curl --fail --silent --show-error "${api_url}${path}")"
  printf '%s' "${page_body}" | EXPECTED_TITLE="${expected_title}" PAGE_PATH="${path}" node -e '
    const fs = require("node:fs");
    const body = fs.readFileSync(0, "utf8");
    const expectedTitle = process.env.EXPECTED_TITLE;
    const pagePath = process.env.PAGE_PATH;
    if (!body.includes(`<title>${expectedTitle}</title>`)) {
      throw new Error(`${pagePath} is missing the expected <title>.`);
    }
    if (!body.includes(`<h1>${expectedTitle}</h1>`)) {
      throw new Error(`${pagePath} is missing the expected heading.`);
    }
    console.log(`Legal page: ${pagePath} -> ${expectedTitle}`);
  '
}

inspect_service_posture() {
  local service_name="$1"
  local expected_ingress="$2"
  local expected_service_account="$3"
  local label="$4"
  local service_json

  service_json="$(gcloud run services describe "${service_name}" \
    --project "${project_id}" \
    --region "${region}" \
    --format=json)"

  printf '%s' "${service_json}" | \
    SERVICE_NAME="${service_name}" \
    SERVICE_LABEL="${label}" \
    EXPECTED_INGRESS="${expected_ingress}" \
    EXPECTED_SERVICE_ACCOUNT="${expected_service_account}" \
    node -e '
      const fs = require("node:fs");
      const body = JSON.parse(fs.readFileSync(0, "utf8"));
      const annotations = {
        ...(body.metadata?.annotations ?? {}),
        ...(body.spec?.template?.metadata?.annotations ?? {}),
      };
      const ingress = annotations["run.googleapis.com/ingress"] ?? "unknown";
      const serviceAccountName = body.spec?.template?.spec?.serviceAccountName ?? "";
      const ready = Array.isArray(body.status?.conditions)
        && body.status.conditions.some((condition) => condition.type === "Ready" && condition.status === "True");
      if (!ready) {
        throw new Error(`${process.env.SERVICE_LABEL} service is not Ready.`);
      }
      if (process.env.EXPECTED_INGRESS && ingress !== process.env.EXPECTED_INGRESS) {
        throw new Error(
          `${process.env.SERVICE_LABEL} service ingress is "${ingress}", expected "${process.env.EXPECTED_INGRESS}".`,
        );
      }
      if (process.env.EXPECTED_SERVICE_ACCOUNT && serviceAccountName !== process.env.EXPECTED_SERVICE_ACCOUNT) {
        throw new Error(
          `${process.env.SERVICE_LABEL} service account is "${serviceAccountName}", expected "${process.env.EXPECTED_SERVICE_ACCOUNT}".`,
        );
      }
      console.log(
        `${process.env.SERVICE_LABEL} posture: ingress=${ingress} serviceAccount=${serviceAccountName || "unknown"} url=${body.status?.url || "n/a"}`,
      );
    '
}

assert_run_invoker_binding() {
  local service_name="$1"
  local expected_member="$2"
  local label="$3"
  local policy_json

  policy_json="$(gcloud run services get-iam-policy "${service_name}" \
    --project "${project_id}" \
    --region "${region}" \
    --format=json)"

  printf '%s' "${policy_json}" | \
    EXPECTED_MEMBER="${expected_member}" \
    SERVICE_LABEL="${label}" \
    node -e '
      const fs = require("node:fs");
      const body = JSON.parse(fs.readFileSync(0, "utf8"));
      const invokerMembers = new Set(
        (body.bindings ?? [])
          .filter((binding) => binding.role === "roles/run.invoker")
          .flatMap((binding) => binding.members ?? []),
      );
      if (!invokerMembers.has(process.env.EXPECTED_MEMBER)) {
        throw new Error(
          `${process.env.SERVICE_LABEL} is missing roles/run.invoker for ${process.env.EXPECTED_MEMBER}.`,
        );
      }
      console.log(`${process.env.SERVICE_LABEL} invoker binding: ${process.env.EXPECTED_MEMBER}`);
    '
}

assert_service_network_posture() {
  local service_name="$1"
  local expected_connector="$2"
  local expected_egress="$3"
  local label="$4"
  local service_json

  service_json="$(gcloud run services describe "${service_name}" \
    --project "${project_id}" \
    --region "${region}" \
    --format=json)"

  printf '%s' "${service_json}" | \
    EXPECTED_CONNECTOR="${expected_connector}" \
    EXPECTED_EGRESS="${expected_egress}" \
    SERVICE_LABEL="${label}" \
    node -e '
      const fs = require("node:fs");
      const body = JSON.parse(fs.readFileSync(0, "utf8"));
      const annotations = {
        ...(body.metadata?.annotations ?? {}),
        ...(body.spec?.template?.metadata?.annotations ?? {}),
      };
      const connector = annotations["run.googleapis.com/vpc-access-connector"] ?? "";
      const egress = annotations["run.googleapis.com/vpc-access-egress"] ?? "";
      if (process.env.EXPECTED_CONNECTOR && connector !== process.env.EXPECTED_CONNECTOR) {
        throw new Error(`${process.env.SERVICE_LABEL} VPC connector is "${connector}", expected "${process.env.EXPECTED_CONNECTOR}".`);
      }
      if (process.env.EXPECTED_EGRESS && egress !== process.env.EXPECTED_EGRESS) {
        throw new Error(`${process.env.SERVICE_LABEL} VPC egress is "${egress}", expected "${process.env.EXPECTED_EGRESS}".`);
      }
      console.log(`${process.env.SERVICE_LABEL} network posture: connector=${connector} egress=${egress}`);
    '
}

assert_service_image_reference() {
  local service_name="$1"
  local expected_image_repo="$2"
  local label="$3"
  local service_json

  service_json="$(gcloud run services describe "${service_name}" \
    --project "${project_id}" \
    --region "${region}" \
    --format=json)"

  printf '%s' "${service_json}" | \
    EXPECTED_IMAGE_REPO="${expected_image_repo}" \
    EXPECTED_IMAGE_REFERENCE_MODE="${deploy_image_reference_mode}" \
    SERVICE_LABEL="${label}" \
    node -e '
      const fs = require("node:fs");
      const body = JSON.parse(fs.readFileSync(0, "utf8"));
      const image = body.spec?.template?.spec?.containers?.[0]?.image ?? "";
      if (!image.startsWith(process.env.EXPECTED_IMAGE_REPO)) {
        throw new Error(
          `${process.env.SERVICE_LABEL} image "${image}" does not match repo "${process.env.EXPECTED_IMAGE_REPO}".`,
        );
      }
      if (process.env.EXPECTED_IMAGE_REFERENCE_MODE === "digest" && !image.includes("@sha256:")) {
        throw new Error(`${process.env.SERVICE_LABEL} image "${image}" is not pinned by digest.`);
      }
      if (process.env.EXPECTED_IMAGE_REFERENCE_MODE === "tag" && image.includes("@sha256:")) {
        throw new Error(`${process.env.SERVICE_LABEL} image "${image}" unexpectedly uses a digest ref in tag mode.`);
      }
      console.log(`${process.env.SERVICE_LABEL} image: ${image}`);
    '
}

assert_cloud_nat_posture() {
  if ! gcloud compute routers nats describe "${cloud_nat_name}" \
    --router "${cloud_nat_router_name}" \
    --region "${region}" \
    --project "${project_id}" >/dev/null 2>&1; then
    echo "Cloud NAT '${cloud_nat_name}' was expected but not found on router '${cloud_nat_router_name}'." >&2
    exit 1
  fi

  echo "Cloud NAT posture: router=${cloud_nat_router_name} nat=${cloud_nat_name}"
}

api_service_account_email="${api_service_account}@${project_id}.iam.gserviceaccount.com"
worker_service_account_email="${worker_service_account}@${project_id}.iam.gserviceaccount.com"
sandbox_service_account_email="${sandbox_service_account}@${project_id}.iam.gserviceaccount.com"

api_url="$(gcloud run services describe "${api_service}" \
  --project "${project_id}" \
  --region "${region}" \
  --format='value(status.url)')"

if [[ -z "${api_url}" ]]; then
  echo "API service URL not found. Deploy the API first." >&2
  exit 1
fi

echo "API URL: ${api_url}"
health_response="$(curl --fail --silent --show-error "${api_url}/health")"
printf '%s' "${health_response}" | EXPECTED_ADAPTER_KIND="${execution_adapter_kind}" EXPECTED_PROVIDER_MODE="${provider_mode}" node -e '
  const fs = require("node:fs");
  const body = JSON.parse(fs.readFileSync(0, "utf8"));
  if (!body.ok || !body.runtimeMode || !body.execution?.adapterKind || !body.notifications?.receiptTracking) {
    throw new Error("API health response is missing runtime posture metadata.");
  }
  if (!body.database?.connectivityMode || !body.database?.driver || typeof body.database.remote !== "boolean") {
    throw new Error("API health response is missing database posture metadata.");
  }
  if (typeof body.execution.remoteServiceConfigured !== "boolean" || !body.execution.executorKind) {
    throw new Error("API health response is missing remote sandbox posture fields.");
  }
  if (body.worker !== "external") {
    throw new Error(`API should report an external worker in Cloud Run, got "${body.worker}".`);
  }
  if (body.execution.adapterKind !== process.env.EXPECTED_ADAPTER_KIND) {
    throw new Error(
      `API execution adapter kind "${body.execution.adapterKind}" does not match deploy config "${process.env.EXPECTED_ADAPTER_KIND}".`,
    );
  }
  if (body.runtimeMode !== process.env.EXPECTED_PROVIDER_MODE) {
    throw new Error(
      `API runtime mode "${body.runtimeMode}" does not match deploy config "${process.env.EXPECTED_PROVIDER_MODE}".`,
    );
  }
  console.log(
    `Health: worker=${body.worker} runtime=${body.runtimeMode} db=${body.database.connectivityMode}/${body.database.driver} execution=${body.execution.adapterKind}/${body.execution.executorKind} artifacts=${body.artifactStore} remote=${body.execution.remoteServiceConfigured}`,
  );
'

assert_public_legal_page "${api_url}" "/privacy" "Flaude Privacy Policy"
assert_public_legal_page "${api_url}" "/terms" "Flaude Terms of Service"
assert_public_legal_page "${api_url}" "/account-deletion" "Flaude Account Deletion"

inspect_service_posture "${api_service}" "all" "${api_service_account_email}" "API"
assert_service_image_reference "${api_service}" "${api_image}" "API"
inspect_service_posture "${worker_service}" "internal" "${worker_service_account_email}" "Worker"
assert_service_image_reference "${worker_service}" "${worker_image}" "Worker"
if [[ "${api_use_vpc_connector}" == "true" ]]; then
  assert_service_network_posture "${api_service}" "${vpc_connector_name}" "${api_vpc_egress}" "API"
fi
if [[ "${worker_use_vpc_connector}" == "true" ]]; then
  assert_service_network_posture "${worker_service}" "${vpc_connector_name}" "${worker_vpc_egress}" "Worker"
fi
if needs_cloud_nat; then
  assert_cloud_nat_posture
fi

if [[ "${execution_adapter_kind}" == "managed_vendor" ]]; then
  inspect_service_posture "${sandbox_service}" "${sandbox_ingress}" "${sandbox_service_account_email}" "Sandbox"
  assert_service_image_reference "${sandbox_service}" "${sandbox_image}" "Sandbox"
  assert_run_invoker_binding "${sandbox_service}" "serviceAccount:${worker_service_account_email}" "Sandbox"
fi

timestamp="$(date +%s)"
register_payload="$(cat <<EOF
{"deviceId":"smoke-device-${timestamp}","email":"smoke-${timestamp}@example.com","name":"Smoke Test","password":"smoke-test-password"}
EOF
)"

register_response="$(
  curl --fail --silent --show-error \
    -X POST "${api_url}/v1/auth/register" \
    -H "Content-Type: application/json" \
    -d "${register_payload}"
)"

access_token="$(printf '%s' "${register_response}" | node -e 'const fs=require("node:fs"); const body=JSON.parse(fs.readFileSync(0, "utf8")); process.stdout.write(body.tokens.accessToken);')"
workspace_id="$(printf '%s' "${register_response}" | node -e 'const fs=require("node:fs"); const body=JSON.parse(fs.readFileSync(0, "utf8")); process.stdout.write(body.currentWorkspaceId);')"
project_id="$(printf '%s' "${register_response}" | node -e 'const fs=require("node:fs"); const body=JSON.parse(fs.readFileSync(0, "utf8")); process.stdout.write(body.project.id);')"

echo "Registered smoke user workspace: ${workspace_id}"

me_response="$(
  curl --fail --silent --show-error \
    -H "Authorization: Bearer ${access_token}" \
    "${api_url}/v1/me"
)"
printf '%s' "${me_response}" | node -e '
  const fs = require("node:fs");
  const body = JSON.parse(fs.readFileSync(0, "utf8"));
  if (!body.user?.id || !body.currentWorkspaceId) {
    throw new Error("Smoke test could not load /v1/me.");
  }
  console.log(`Me check: user=${body.user.email} workspace=${body.currentWorkspaceId}`);
'

catalog_response="$(
  curl --fail --silent --show-error \
    -H "Authorization: Bearer ${access_token}" \
    "${api_url}/v1/catalog/providers?workspaceId=${workspace_id}"
)"

printf '%s' "${catalog_response}" | EXPECTED_PROVIDER_MODE="${provider_mode}" ALLOW_BYOK_ONLY_LIVE_MODE="${allow_byok_only_live_mode}" MANAGED_PROVIDER_COUNT="$(configured_live_provider_count)" node -e '
  const fs = require("node:fs");
  const body = JSON.parse(fs.readFileSync(0, "utf8"));
  if (!body.runtimeMode || !Array.isArray(body.providers)) {
    throw new Error("Provider catalog is missing runtime metadata.");
  }
  if (body.runtimeMode !== process.env.EXPECTED_PROVIDER_MODE) {
    throw new Error(`Provider catalog runtime "${body.runtimeMode}" does not match deploy config "${process.env.EXPECTED_PROVIDER_MODE}".`);
  }
  if (process.env.EXPECTED_PROVIDER_MODE === "mock") {
    const mockProvider = body.providers.find((provider) => provider.providerId === "mock");
    if (!mockProvider || mockProvider.readiness?.requestPath !== "mock") {
      throw new Error("Mock provider readiness is not healthy.");
    }
  } else {
    const readyLiveProviders = body.providers.filter(
      (provider) =>
        provider.providerId !== "mock"
        && provider.readiness?.available
        && provider.readiness?.requestPath === "live",
    );
    if (Number(process.env.MANAGED_PROVIDER_COUNT) > 0 && readyLiveProviders.length < 1) {
      throw new Error("Live provider mode requires at least one ready non-mock provider.");
    }
    if (Number(process.env.MANAGED_PROVIDER_COUNT) === 0 && process.env.ALLOW_BYOK_ONLY_LIVE_MODE !== "true") {
      throw new Error("Live provider mode has no managed provider secrets and BYOK-only live mode is not enabled.");
    }
  }
  const readyCount = body.providers.filter((provider) => provider.readiness?.available).length;
  console.log(`Provider catalog: runtime=${body.runtimeMode} ready=${readyCount}/${body.providers.length}`);
'

run_payload="$(cat <<EOF
{"command":"echo smoke-run-ok","projectId":"${project_id}","workspaceId":"${workspace_id}"}
EOF
)"

run_response="$(
  curl --fail --silent --show-error \
    -X POST "${api_url}/v1/runs" \
    -H "Authorization: Bearer ${access_token}" \
    -H "Content-Type: application/json" \
    -H "Idempotency-Key: smoke-run-${timestamp}" \
    -d "${run_payload}"
)"

job_id="$(printf '%s' "${run_response}" | node -e 'const fs=require("node:fs"); const body=JSON.parse(fs.readFileSync(0, "utf8")); process.stdout.write(body.job.id);')"
echo "Submitted smoke run job: ${job_id}"

job_status=""
job_error_code=""
job_error_message=""
for _ in $(seq 1 20); do
  job_response="$(
    curl --fail --silent --show-error \
      -H "Authorization: Bearer ${access_token}" \
      "${api_url}/v1/jobs/${job_id}"
  )"

  job_status="$(printf '%s' "${job_response}" | node -e 'const fs=require("node:fs"); const body=JSON.parse(fs.readFileSync(0, "utf8")); process.stdout.write(body.job.status);')"
  job_error_code="$(printf '%s' "${job_response}" | node -e 'const fs=require("node:fs"); const body=JSON.parse(fs.readFileSync(0, "utf8")); process.stdout.write(body.job.errorCode ?? "");')"
  job_error_message="$(printf '%s' "${job_response}" | node -e 'const fs=require("node:fs"); const body=JSON.parse(fs.readFileSync(0, "utf8")); process.stdout.write(body.job.errorMessage ?? "");')"

  if [[ "${job_status}" == "succeeded" || "${job_status}" == "failed" || "${job_status}" == "canceled" || "${job_status}" == "timed_out" || "${job_status}" == "blocked_by_policy" ]]; then
    break
  fi

  sleep 1
done

if [[ "${job_status}" != "succeeded" ]]; then
  echo "Smoke run did not succeed. status=${job_status} code=${job_error_code} message=${job_error_message}" >&2
  exit 1
fi

echo "Smoke run completed with status: ${job_status}"

events_response="$(
  curl --fail --silent --show-error \
    -H "Authorization: Bearer ${access_token}" \
    "${api_url}/v1/jobs/${job_id}/events"
)"

printf '%s' "${events_response}" | node -e '
  const fs = require("node:fs");
  const body = JSON.parse(fs.readFileSync(0, "utf8"));
  const hasCompletion = body.events?.some((event) => event.eventType === "job.completed");
  const hasLog = body.events?.some(
    (event) => event.eventType === "run.log" && String(event.payload?.line ?? "").includes("smoke-run-ok"),
  );
  if (!hasCompletion || !hasLog) {
    throw new Error("Smoke run events are missing completion or expected output.");
  }
  console.log(`Smoke run events: ${body.events.length} recorded`);
'
