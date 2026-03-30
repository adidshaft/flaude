#!/usr/bin/env bash

set -euo pipefail

project="${GCP_PROJECT:?Set GCP_PROJECT to your Google Cloud project id.}"
region="${GCP_REGION:?Set GCP_REGION to your deployment region, for example us-central1.}"
repository="${GCP_ARTIFACT_REPOSITORY:-flaude}"
bucket="${GCP_ARTIFACT_BUCKET:?Set GCP_ARTIFACT_BUCKET to the GCS bucket that will hold artifacts.}"

gcloud services enable \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  run.googleapis.com \
  secretmanager.googleapis.com \
  sqladmin.googleapis.com \
  storage.googleapis.com \
  --project "${project}"

if ! gcloud artifacts repositories describe "${repository}" --location "${region}" --project "${project}" >/dev/null 2>&1; then
  gcloud artifacts repositories create "${repository}" \
    --repository-format docker \
    --location "${region}" \
    --description "Flaude container images" \
    --project "${project}"
fi

if ! gcloud storage buckets describe "gs://${bucket}" --project "${project}" >/dev/null 2>&1; then
  gcloud storage buckets create "gs://${bucket}" --location "${region}" --project "${project}"
fi

cat <<EOF
Bootstrap complete for project ${project}.

Next steps:
1. Create Secret Manager entries for:
   - flaude-db-url
   - flaude-jwt-secret
   - optionally flaude-openai-api-key, flaude-anthropic-api-key, flaude-google-api-key
2. Copy deploy/gcp/env.example to deploy/gcp/.env and fill in your project-specific values.
3. Deploy with:
   PROJECT_ID=${project} REGION=${region} ./deploy/gcp/deploy-api.sh
   PROJECT_ID=${project} REGION=${region} ./deploy/gcp/deploy-worker.sh
EOF
