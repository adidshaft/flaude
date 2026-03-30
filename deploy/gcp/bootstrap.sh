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

echo "Bootstrap complete."
