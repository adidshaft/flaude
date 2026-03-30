#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

ensure_logged_in

print_env

gcloud services enable \
  artifactregistry.googleapis.com \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  compute.googleapis.com \
  servicenetworking.googleapis.com \
  secretmanager.googleapis.com \
  storage.googleapis.com \
  sqladmin.googleapis.com \
  vpcaccess.googleapis.com \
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

if ! secret_ready "${sandbox_shared_secret_name}"; then
  create_or_update_secret "${sandbox_shared_secret_name}" "$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))')"
fi

cat <<EOF
Bootstrap complete for project ${project_id}.

Next steps:
1. Copy deploy/gcp/env.example to deploy/gcp/.env and fill in your project-specific values.
2. Provision IAM:
   ./deploy/gcp/provision-iam.sh
3. If DB_CONNECTIVITY_MODE=private_ip or a service needs a VPC connector, provision networking:
   ./deploy/gcp/provision-network.sh
4. Provision Cloud SQL and required secrets:
   ./deploy/gcp/provision-sql.sh
5. Optionally add provider secrets:
   - ${openai_api_key_secret_name}
   - ${anthropic_api_key_secret_name}
   - ${google_api_key_secret_name}
6. Build images once for the current tag:
   PROJECT_ID=${project_id} REGION=${region} IMAGE_TAG=$(git rev-parse --short HEAD) ./deploy/gcp/build-images.sh
7. Deploy those prebuilt images:
   PROJECT_ID=${project_id} REGION=${region} IMAGE_TAG=$(git rev-parse --short HEAD) ./deploy/gcp/deploy-sandbox.sh
   PROJECT_ID=${project_id} REGION=${region} IMAGE_TAG=$(git rev-parse --short HEAD) ./deploy/gcp/deploy-api.sh
   PROJECT_ID=${project_id} REGION=${region} IMAGE_TAG=$(git rev-parse --short HEAD) ./deploy/gcp/deploy-worker.sh
   If you intentionally want a deploy command to build first, set DEPLOY_IMAGE_MODE=build.
8. Smoke-test with:
   PROJECT_ID=${project_id} REGION=${region} ./deploy/gcp/smoke-test.sh
9. Or run the whole sequence once values are ready:
   PROJECT_ID=${project_id} REGION=${region} ./deploy/gcp/deploy-all.sh
   deploy-all prefers prebuilt images and will build once only if the requested IMAGE_TAG is missing.
EOF
