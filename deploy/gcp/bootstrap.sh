#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

ensure_logged_in

print_env

gcloud services enable \
  artifactregistry.googleapis.com \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  secretmanager.googleapis.com \
  storage.googleapis.com \
  sqladmin.googleapis.com \
  pubsub.googleapis.com \
  --project "${project_id}"

if ! gcloud artifacts repositories describe "${repository}" --location "${region}" --project "${project_id}" >/dev/null 2>&1; then
  gcloud artifacts repositories create "${repository}" \
    --repository-format=docker \
    --location="${region}" \
    --project="${project_id}" \
    --description="Flaude container images"
fi

if ! gcloud storage buckets describe "gs://${artifact_bucket}" --project "${project_id}" >/dev/null 2>&1; then
  gcloud storage buckets create "gs://${artifact_bucket}" \
    --project="${project_id}" \
    --location="${region}" \
    --uniform-bucket-level-access
fi

cat <<EOF
Bootstrap complete for project ${project_id}.

Next steps:
1. Create Secret Manager entries for:
   - ${db_url_secret_name}
   - ${jwt_secret_name}
   - optionally ${openai_api_key_secret_name}, ${anthropic_api_key_secret_name}, ${google_api_key_secret_name}
2. Copy deploy/gcp/env.example to deploy/gcp/.env and fill in your project-specific values.
3. Deploy with:
   PROJECT_ID=${project_id} REGION=${region} ./deploy/gcp/deploy-api.sh
   PROJECT_ID=${project_id} REGION=${region} ./deploy/gcp/deploy-worker.sh
EOF
