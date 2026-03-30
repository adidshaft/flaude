#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

ensure_logged_in

gcloud builds submit "${repo_root}" \
  --config "${repo_root}/deploy/gcp/cloudbuild.yaml" \
  --substitutions "_REGION=${region},_REPOSITORY=${repository}" \
  --project "${project_id}"

gcloud run deploy "${worker_service}" \
  --image "${worker_image}:latest" \
  --project "${project_id}" \
  --region "${region}" \
  --platform managed \
  --no-allow-unauthenticated \
  --ingress internal \
  --port 8080 \
  --cpu 1 \
  --memory 512Mi \
  --concurrency 1 \
  --no-cpu-throttling \
  --set-env-vars "NODE_ENV=production,FLAUDE_PROVIDER_MODE=${provider_mode},FLAUDE_ARTIFACT_STORE=gcs,FLAUDE_GCS_BUCKET=${artifact_bucket},FLAUDE_GCS_PREFIX=${gcs_prefix},FLAUDE_GCP_PROJECT_ID=${project_id},FLAUDE_STORAGE_ROOT=/tmp/flaude" \
  --set-secrets "FLAUDE_JWT_SECRET=${jwt_secret_name}:latest,FLAUDE_DB_URL=${db_url_secret_name}:latest,FLAUDE_OPENAI_API_KEY=${openai_api_key_secret_name}:latest,FLAUDE_ANTHROPIC_API_KEY=${anthropic_api_key_secret_name}:latest,FLAUDE_GOOGLE_GENERATIVE_AI_API_KEY=${google_api_key_secret_name}:latest" \
  --min-instances 1

echo "Worker deployed."
