#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

ensure_logged_in
require_command curl
require_command node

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
printf '%s' "${health_response}" | node -e '
  const fs = require("node:fs");
  const body = JSON.parse(fs.readFileSync(0, "utf8"));
  if (!body.ok || !body.runtimeMode || !body.execution?.adapterKind || !body.notifications?.receiptTracking) {
    throw new Error("API health response is missing runtime posture metadata.");
  }
  if (typeof body.execution.remoteServiceConfigured !== "boolean" || !body.execution.executorKind) {
    throw new Error("API health response is missing remote sandbox posture fields.");
  }
  console.log(
    `Health: worker=${body.worker} runtime=${body.runtimeMode} execution=${body.execution.adapterKind}/${body.execution.executorKind} artifacts=${body.artifactStore} remote=${body.execution.remoteServiceConfigured}`,
  );
'

sandbox_ready="$(gcloud run services describe "${sandbox_service}" \
  --project "${project_id}" \
  --region "${region}" \
  --format='value(status.conditions[0].status)' 2>/dev/null || true)"

if [[ -n "${sandbox_ready}" ]]; then
  echo "Sandbox service ready condition: ${sandbox_ready}"
fi

worker_url="$(gcloud run services describe "${worker_service}" \
  --project "${project_id}" \
  --region "${region}" \
  --format='value(status.url)' 2>/dev/null || true)"

if [[ -n "${worker_url}" ]]; then
  worker_health_response="$(curl --fail --silent --show-error "${worker_url}/healthz")"
  printf '%s' "${worker_health_response}" | node -e '
    const fs = require("node:fs");
    const body = JSON.parse(fs.readFileSync(0, "utf8"));
    if (!body.ok || body.service !== "worker" || !body.execution?.adapterKind || !body.notifications?.receiptTracking) {
      throw new Error("Worker health response is missing runtime posture metadata.");
    }
    console.log(
      `Worker health: runtime=${body.runtimeMode} execution=${body.execution.adapterKind}/${body.execution.executorKind} artifacts=${body.artifactStore} remote=${body.execution.remoteServiceConfigured}`,
    );
  '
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

printf '%s' "${catalog_response}" | node -e '
  const fs = require("node:fs");
  const body = JSON.parse(fs.readFileSync(0, "utf8"));
  if (!body.runtimeMode || !Array.isArray(body.providers)) {
    throw new Error("Provider catalog is missing runtime metadata.");
  }
  const mockProvider = body.providers.find((provider) => provider.providerId === "mock");
  if (!mockProvider || mockProvider.readiness?.requestPath !== "mock") {
    throw new Error("Mock provider readiness is not healthy.");
  }
  const readyCount = body.providers.filter((provider) => provider.readiness?.available).length;
  console.log(`Provider catalog: runtime=${body.runtimeMode} ready=${readyCount}/${body.providers.length}`);
'
