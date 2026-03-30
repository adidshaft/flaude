#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

ensure_logged_in

secret_flags="$(secret_bindings_csv)"
cloudsql_flag=()
skip_image_build="${SKIP_IMAGE_BUILD:-0}"

if gcloud sql instances describe "${cloudsql_instance}" --project "${project_id}" >/dev/null 2>&1; then
  cloudsql_flag+=(--add-cloudsql-instances "$(cloudsql_connection_name)")
fi

if [[ "${skip_image_build}" != "1" ]]; then
  build_images
fi

gcloud run deploy "${api_service}" \
  --image "${api_image}:${image_tag}" \
  --project "${project_id}" \
  --region "${region}" \
  --platform managed \
  --allow-unauthenticated \
  --port 8080 \
  --service-account "${api_service_account}@${project_id}.iam.gserviceaccount.com" \
  "${cloudsql_flag[@]}" \
  --set-env-vars "NODE_ENV=production,FLAUDE_PROVIDER_MODE=${provider_mode},FLAUDE_ENABLE_EMBEDDED_WORKER=false,FLAUDE_ARTIFACT_STORE=gcs,FLAUDE_GCS_BUCKET=${artifact_bucket},FLAUDE_GCS_PREFIX=${gcs_prefix},FLAUDE_GCP_PROJECT_ID=${project_id},FLAUDE_STORAGE_ROOT=/tmp/flaude" \
  --set-secrets "${secret_flags}" \
  --min-instances 1

echo "API deployed."
