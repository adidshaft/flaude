#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

ensure_logged_in
require_secret "${sandbox_shared_secret_name}"
require_live_provider_posture
worker_member="serviceAccount:${worker_service_account}@${project_id}.iam.gserviceaccount.com"
deploy_image="${sandbox_image}:${image_tag}"

ensure_deploy_image "${deploy_image}"

secret_flags="$(sandbox_secret_bindings_csv)"

gcloud run deploy "${sandbox_service}" \
  --image "${deploy_image}" \
  --project "${project_id}" \
  --region "${region}" \
  --platform managed \
  --no-allow-unauthenticated \
  --ingress "${sandbox_ingress}" \
  --port 8080 \
  --cpu 1 \
  --memory 512Mi \
  --concurrency 2 \
  --no-cpu-throttling \
  --service-account "${sandbox_service_account}@${project_id}.iam.gserviceaccount.com" \
  --set-env-vars "NODE_ENV=production,FLAUDE_STORAGE_ROOT=/tmp/flaude,FLAUDE_SANDBOX_ALLOWLIST_EGRESS=${sandbox_allowlist_egress},FLAUDE_SANDBOX_EXECUTOR_KIND=${sandbox_executor_kind}" \
  --set-secrets "${secret_flags}" \
  --min-instances 1

gcloud run services add-iam-policy-binding "${sandbox_service}" \
  --project "${project_id}" \
  --region "${region}" \
  --member "${worker_member}" \
  --role "roles/run.invoker" >/dev/null

echo "Sandbox deployed."
