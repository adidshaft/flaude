#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

ensure_logged_in
validate_db_connectivity_mode
require_live_provider_posture

secret_flags="$(runtime_secret_bindings_csv)"
cloudsql_flag=()
network_flags=()
deploy_flags=()
sandbox_url=""
sandbox_identity_audience_value="${sandbox_identity_audience}"
deploy_image="$(resolve_deploy_image_ref "${worker_image}")"

if [[ "${db_connectivity_mode}" == "connector" ]] && cloudsql_instance_exists; then
  cloudsql_flag+=(--add-cloudsql-instances "$(cloudsql_connection_name)")
else
  cloudsql_flag+=(--clear-cloudsql-instances)
fi

if [[ "${db_connectivity_mode}" == "private_ip" && "${worker_use_vpc_connector}" != "true" ]]; then
  echo "DB_CONNECTIVITY_MODE=private_ip requires WORKER_USE_VPC_CONNECTOR=true." >&2
  exit 1
fi

if [[ "${execution_adapter_kind}" == "managed_vendor" ]]; then
  require_secret "${sandbox_shared_secret_name}"
  sandbox_url="$(sandbox_service_url)"
  if [[ -z "${sandbox_url}" ]]; then
    echo "Sandbox service URL not found. Deploy the sandbox service first." >&2
    exit 1
  fi
  if [[ -z "${sandbox_identity_audience_value}" ]]; then
    sandbox_identity_audience_value="${sandbox_url}"
  fi
  if [[ "${worker_use_vpc_connector}" == "true" ]]; then
    network_flags+=(--vpc-connector "${vpc_connector_name}" --vpc-egress "${worker_vpc_egress}")
  else
    network_flags+=(--clear-vpc-connector --vpc-egress private-ranges-only)
  fi
elif [[ "${worker_use_vpc_connector}" == "true" ]]; then
  network_flags+=(--vpc-connector "${vpc_connector_name}" --vpc-egress "${worker_vpc_egress}")
else
  network_flags+=(--clear-vpc-connector --vpc-egress private-ranges-only)
fi

if (( ${#cloudsql_flag[@]} > 0 )); then
  deploy_flags+=("${cloudsql_flag[@]}")
fi
if (( ${#network_flags[@]} > 0 )); then
  deploy_flags+=("${network_flags[@]}")
fi

gcloud run deploy "${worker_service}" \
  --image "${deploy_image}" \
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
  --service-account "${worker_service_account}@${project_id}.iam.gserviceaccount.com" \
  "${deploy_flags[@]}" \
  --set-env-vars "NODE_ENV=production,FLAUDE_PROVIDER_MODE=${provider_mode},FLAUDE_ARTIFACT_STORE=gcs,FLAUDE_GCS_BUCKET=${artifact_bucket},FLAUDE_GCS_PREFIX=${gcs_prefix},FLAUDE_GCP_PROJECT_ID=${project_id},FLAUDE_STORAGE_ROOT=/tmp/flaude,FLAUDE_DB_CONNECTIVITY_MODE=${db_connectivity_mode},FLAUDE_EXECUTION_ADAPTER_KIND=${execution_adapter_kind},FLAUDE_SANDBOX_SERVICE_URL=${sandbox_url},FLAUDE_SANDBOX_IDENTITY_AUDIENCE=${sandbox_identity_audience_value},FLAUDE_SANDBOX_ALLOWLIST_EGRESS=${sandbox_allowlist_egress},FLAUDE_SANDBOX_EXECUTOR_KIND=${sandbox_executor_kind},FLAUDE_API_USE_VPC_CONNECTOR=${api_use_vpc_connector},FLAUDE_API_VPC_EGRESS=${api_vpc_egress},FLAUDE_WORKER_USE_VPC_CONNECTOR=${worker_use_vpc_connector},FLAUDE_WORKER_VPC_EGRESS=${worker_vpc_egress},FLAUDE_ENABLE_CLOUD_NAT=${enable_cloud_nat},FLAUDE_DEPLOY_IMAGE_REFERENCE_MODE=${deploy_image_reference_mode}" \
  --set-secrets "${secret_flags}" \
  --min-instances 1

echo "Worker deployed."
