#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

if [[ -f "${repo_root}/deploy/gcp/.env" ]]; then
  # Optional local override file for deploy-time variables.
  set -a
  source "${repo_root}/deploy/gcp/.env"
  set +a
fi

project_id="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null || true)}"
region="${REGION:-us-central1}"
repository="${REPOSITORY:-flaude}"
api_service="${API_SERVICE:-flaude-api}"
worker_service="${WORKER_SERVICE:-flaude-worker}"
artifact_bucket="${ARTIFACT_BUCKET:-${project_id}-flaude-artifacts}"
gcs_prefix="${GCS_PREFIX:-prod}"
provider_mode="${PROVIDER_MODE:-live}"
jwt_secret_name="${JWT_SECRET_NAME:-flaude-jwt-secret}"
db_url_secret_name="${DB_URL_SECRET_NAME:-flaude-db-url}"
openai_api_key_secret_name="${OPENAI_API_KEY_SECRET_NAME:-flaude-openai-key}"
anthropic_api_key_secret_name="${ANTHROPIC_API_KEY_SECRET_NAME:-flaude-anthropic-key}"
google_api_key_secret_name="${GOOGLE_API_KEY_SECRET_NAME:-flaude-gemini-key}"
api_image="${API_IMAGE:-${region}-docker.pkg.dev/${project_id}/${repository}/api}"
worker_image="${WORKER_IMAGE:-${region}-docker.pkg.dev/${project_id}/${repository}/worker}"

if [[ -z "${project_id}" ]]; then
  echo "Set PROJECT_ID or run 'gcloud config set project <id>' first." >&2
  exit 1
fi

require_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Missing required command: $1" >&2
    exit 1
  fi
}

ensure_logged_in() {
  require_command gcloud
}

build_tag() {
  git rev-parse --short HEAD 2>/dev/null || echo latest
}

print_env() {
  cat <<EOF
PROJECT_ID=${project_id}
REGION=${region}
REPOSITORY=${repository}
API_SERVICE=${api_service}
WORKER_SERVICE=${worker_service}
ARTIFACT_BUCKET=${artifact_bucket}
GCS_PREFIX=${gcs_prefix}
PROVIDER_MODE=${provider_mode}
JWT_SECRET_NAME=${jwt_secret_name}
DB_URL_SECRET_NAME=${db_url_secret_name}
OPENAI_API_KEY_SECRET_NAME=${openai_api_key_secret_name}
ANTHROPIC_API_KEY_SECRET_NAME=${anthropic_api_key_secret_name}
GOOGLE_API_KEY_SECRET_NAME=${google_api_key_secret_name}
API_IMAGE=${api_image}
WORKER_IMAGE=${worker_image}
EOF
}
