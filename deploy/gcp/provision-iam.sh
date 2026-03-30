#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

ensure_logged_in

print_env

create_service_account_if_missing() {
  local account_name="$1"
  local display_name="$2"

  if gcloud iam service-accounts describe "${account_name}@${project_id}.iam.gserviceaccount.com" \
    --project "${project_id}" >/dev/null 2>&1; then
    return
  fi

  gcloud iam service-accounts create "${account_name}" \
    --project "${project_id}" \
    --display-name "${display_name}" >/dev/null
}

bind_project_role() {
  local member="$1"
  local role="$2"

  retry_with_backoff gcloud projects add-iam-policy-binding "${project_id}" \
    --member "${member}" \
    --role "${role}" >/dev/null
}

bind_bucket_role() {
  local member="$1"
  local role="$2"

  retry_with_backoff gcloud storage buckets add-iam-policy-binding "gs://${artifact_bucket}" \
    --member "${member}" \
    --role "${role}" >/dev/null
}

retry_with_backoff() {
  local attempt=1
  local max_attempts=5
  local delay_seconds=1

  while true; do
    if "$@"; then
      return 0
    fi

    if (( attempt >= max_attempts )); then
      echo "Command failed after ${max_attempts} attempts: $*" >&2
      return 1
    fi

    sleep "${delay_seconds}"
    attempt=$((attempt + 1))
    delay_seconds=$((delay_seconds * 2))
  done
}

create_service_account_if_missing "${api_service_account}" "Flaude API"
create_service_account_if_missing "${worker_service_account}" "Flaude Worker"
create_service_account_if_missing "${sandbox_service_account}" "Flaude Sandbox"

api_member="serviceAccount:${api_service_account}@${project_id}.iam.gserviceaccount.com"
worker_member="serviceAccount:${worker_service_account}@${project_id}.iam.gserviceaccount.com"
sandbox_member="serviceAccount:${sandbox_service_account}@${project_id}.iam.gserviceaccount.com"

bind_project_role "${api_member}" "roles/secretmanager.secretAccessor"
bind_project_role "${api_member}" "roles/cloudsql.client"
bind_bucket_role "${api_member}" "roles/storage.objectViewer"

bind_project_role "${worker_member}" "roles/secretmanager.secretAccessor"
bind_project_role "${worker_member}" "roles/cloudsql.client"
bind_bucket_role "${worker_member}" "roles/storage.objectAdmin"

bind_project_role "${sandbox_member}" "roles/secretmanager.secretAccessor"

cat <<EOF
IAM provisioned for project ${project_id}.

API_SERVICE_ACCOUNT=${api_service_account}@${project_id}.iam.gserviceaccount.com
WORKER_SERVICE_ACCOUNT=${worker_service_account}@${project_id}.iam.gserviceaccount.com
SANDBOX_SERVICE_ACCOUNT=${sandbox_service_account}@${project_id}.iam.gserviceaccount.com
EOF
