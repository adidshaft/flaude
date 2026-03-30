#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

if [[ "${SKIP_DEPLOY_ENV_FILE:-0}" != "1" && -f "${repo_root}/deploy/gcp/.env" ]]; then
  # Optional local defaults file for deploy-time variables. Explicit shell env should still win.
  while IFS= read -r line || [[ -n "${line}" ]]; do
    if [[ -z "${line//[[:space:]]/}" || "${line}" =~ ^[[:space:]]*# ]]; then
      continue
    fi

    if [[ "${line}" != *=* ]]; then
      continue
    fi

    key="${line%%=*}"
    value="${line#*=}"
    key="${key#"${key%%[![:space:]]*}"}"
    key="${key%"${key##*[![:space:]]}"}"

    if [[ -z "${key}" || -n "${!key+x}" ]]; then
      continue
    fi

    value="${value#"${value%%[![:space:]]*}"}"
    value="${value%"${value##*[![:space:]]}"}"
    if [[ "${value}" == \"*\" && "${value}" == *\" ]]; then
      value="${value:1:${#value}-2}"
    elif [[ "${value}" == \'*\' && "${value}" == *\' ]]; then
      value="${value:1:${#value}-2}"
    fi

    export "${key}=${value}"
  done < "${repo_root}/deploy/gcp/.env"
fi

project_id="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null || true)}"
region="${REGION:-us-central1}"
repository="${REPOSITORY:-flaude}"
api_service="${API_SERVICE:-flaude-api}"
worker_service="${WORKER_SERVICE:-flaude-worker}"
sandbox_service="${SANDBOX_SERVICE:-flaude-sandbox}"
api_service_account="${API_SERVICE_ACCOUNT:-flaude-api-sa}"
worker_service_account="${WORKER_SERVICE_ACCOUNT:-flaude-worker-sa}"
sandbox_service_account="${SANDBOX_SERVICE_ACCOUNT:-flaude-sandbox-sa}"
artifact_bucket="${ARTIFACT_BUCKET:-${project_id}-flaude-artifacts}"
vpc_network="${VPC_NETWORK:-flaude-network}"
vpc_subnet="${VPC_SUBNET:-flaude-us-central1}"
vpc_subnet_range="${VPC_SUBNET_RANGE:-10.8.1.0/24}"
vpc_connector_name="${VPC_CONNECTOR_NAME:-flaude-serverless}"
vpc_connector_range="${VPC_CONNECTOR_RANGE:-10.8.0.0/28}"
gcs_prefix="${GCS_PREFIX:-prod}"
provider_mode="${PROVIDER_MODE:-mock}"
allow_byok_only_live_mode="${ALLOW_BYOK_ONLY_LIVE_MODE:-false}"
execution_adapter_kind="${EXECUTION_ADAPTER_KIND:-managed_vendor}"
sandbox_ingress="${SANDBOX_INGRESS:-all}"
sandbox_executor_kind="${SANDBOX_EXECUTOR_KIND:-local_process}"
sandbox_allowlist_egress="${SANDBOX_ALLOWLIST_EGRESS:-false}"
sandbox_identity_audience="${SANDBOX_IDENTITY_AUDIENCE:-}"
db_connectivity_mode="${DB_CONNECTIVITY_MODE:-connector}"
db_private_service_range_name="${DB_PRIVATE_SERVICE_RANGE_NAME:-google-managed-services-${vpc_network}}"
db_private_service_range_prefix_length="${DB_PRIVATE_SERVICE_RANGE_PREFIX_LENGTH:-16}"
api_use_vpc_connector="${API_USE_VPC_CONNECTOR:-$([[ "${db_connectivity_mode}" == "private_ip" ]] && echo true || echo false)}"
api_vpc_egress="${API_VPC_EGRESS:-private-ranges-only}"
worker_use_vpc_connector="${WORKER_USE_VPC_CONNECTOR:-$([[ "${db_connectivity_mode}" == "private_ip" || "${sandbox_ingress}" == "internal" ]] && echo true || echo false)}"
worker_vpc_egress="${WORKER_VPC_EGRESS:-all-traffic}"
enable_cloud_nat="${ENABLE_CLOUD_NAT:-$([[ "${provider_mode}" == "live" && "${worker_use_vpc_connector}" == "true" && "${worker_vpc_egress}" == "all-traffic" ]] && echo true || echo false)}"
cloud_nat_router_name="${CLOUD_NAT_ROUTER_NAME:-flaude-router}"
cloud_nat_name="${CLOUD_NAT_NAME:-flaude-nat}"
jwt_secret_name="${JWT_SECRET_NAME:-flaude-jwt-secret}"
db_url_secret_name="${DB_URL_SECRET_NAME:-flaude-db-url}"
db_password_secret_name="${DB_PASSWORD_SECRET_NAME:-flaude-db-password}"
sandbox_shared_secret_name="${SANDBOX_SHARED_SECRET_NAME:-flaude-sandbox-shared-secret}"
secret_binding_mode="${SECRET_BINDING_MODE:-latest}"
secret_binding_version="${SECRET_BINDING_VERSION:-}"
cloudsql_instance="${CLOUDSQL_INSTANCE:-flaude-pg}"
cloudsql_database_version="${CLOUDSQL_DATABASE_VERSION:-POSTGRES_16}"
cloudsql_tier="${CLOUDSQL_TIER:-db-f1-micro}"
cloudsql_edition="${CLOUDSQL_EDITION:-enterprise}"
db_name="${DB_NAME:-flaude}"
db_user="${DB_USER:-flaudeapp}"
openai_api_key_secret_name="${OPENAI_API_KEY_SECRET_NAME:-flaude-openai-key}"
anthropic_api_key_secret_name="${ANTHROPIC_API_KEY_SECRET_NAME:-flaude-anthropic-key}"
google_api_key_secret_name="${GOOGLE_API_KEY_SECRET_NAME:-flaude-gemini-key}"
api_image="${API_IMAGE:-${region}-docker.pkg.dev/${project_id}/${repository}/api}"
worker_image="${WORKER_IMAGE:-${region}-docker.pkg.dev/${project_id}/${repository}/worker}"
sandbox_image="${SANDBOX_IMAGE:-${region}-docker.pkg.dev/${project_id}/${repository}/sandbox}"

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

network_self_link() {
  echo "projects/${project_id}/global/networks/${vpc_network}"
}

validate_db_connectivity_mode() {
  case "${db_connectivity_mode}" in
    connector|private_ip)
      ;;
    *)
      echo "Unsupported DB_CONNECTIVITY_MODE='${db_connectivity_mode}'. Expected 'connector' or 'private_ip'." >&2
      exit 1
      ;;
  esac
}

validate_provider_mode() {
  case "${provider_mode}" in
    live|mock)
      ;;
    *)
      echo "Unsupported PROVIDER_MODE='${provider_mode}'. Expected 'mock' or 'live'." >&2
      exit 1
      ;;
  esac
}

validate_secret_binding_mode() {
  case "${secret_binding_mode}" in
    latest|pinned)
      ;;
    *)
      echo "Unsupported SECRET_BINDING_MODE='${secret_binding_mode}'. Expected 'latest' or 'pinned'." >&2
      exit 1
      ;;
  esac
}

validate_secret_binding_version() {
  if [[ "${secret_binding_mode}" != "pinned" ]]; then
    return 0
  fi

  if [[ -z "${secret_binding_version}" ]]; then
    echo "SECRET_BINDING_MODE=pinned requires SECRET_BINDING_VERSION to be set to a numeric Secret Manager version." >&2
    exit 1
  fi

  if ! [[ "${secret_binding_version}" =~ ^[1-9][0-9]*$ ]]; then
    echo "SECRET_BINDING_VERSION='${secret_binding_version}' is invalid. Use a positive numeric Secret Manager version." >&2
    exit 1
  fi
}

validate_secret_binding_mode
validate_secret_binding_version

cloudsql_instance_exists() {
  gcloud sql instances describe "${cloudsql_instance}" --project "${project_id}" >/dev/null 2>&1
}

build_tag() {
  git rev-parse --short HEAD 2>/dev/null || echo latest
}

image_tag="${IMAGE_TAG:-$(build_tag)}"
deploy_image_reference_mode="${DEPLOY_IMAGE_REFERENCE_MODE:-digest}"
legacy_skip_image_build="${SKIP_IMAGE_BUILD:-}"
if [[ -n "${DEPLOY_IMAGE_MODE:-}" ]]; then
  deploy_image_mode="${DEPLOY_IMAGE_MODE}"
elif [[ "${legacy_skip_image_build}" == "1" ]]; then
  deploy_image_mode="prebuilt"
elif [[ -n "${legacy_skip_image_build}" ]]; then
  deploy_image_mode="build"
else
  deploy_image_mode="prebuilt"
fi

validate_deploy_image_mode() {
  case "${deploy_image_mode}" in
    auto|build|prebuilt)
      ;;
    *)
      echo "Unsupported DEPLOY_IMAGE_MODE='${deploy_image_mode}'. Expected 'auto', 'build', or 'prebuilt'." >&2
      exit 1
      ;;
  esac
}

validate_deploy_image_reference_mode() {
  case "${deploy_image_reference_mode}" in
    digest|tag)
      ;;
    *)
      echo "Unsupported DEPLOY_IMAGE_REFERENCE_MODE='${deploy_image_reference_mode}'. Expected 'digest' or 'tag'." >&2
      exit 1
      ;;
  esac
}

image_exists() {
  gcloud artifacts docker images describe "$1" \
    --project "${project_id}" >/dev/null 2>&1
}

image_digest() {
  gcloud artifacts docker images describe "$1" \
    --project "${project_id}" \
    --format='value(image_summary.digest)'
}

build_images() {
  gcloud builds submit "${repo_root}" \
    --config "${repo_root}/deploy/gcp/cloudbuild.yaml" \
    --substitutions "_REGION=${region},_REPOSITORY=${repository},_IMAGE_TAG=${image_tag}" \
    --project "${project_id}"
}

ensure_deploy_image() {
  local image_ref="$1"

  validate_deploy_image_mode

  case "${deploy_image_mode}" in
    build)
      build_images
      ;;
    prebuilt)
      if ! image_exists "${image_ref}"; then
        echo "Prebuilt image '${image_ref}' is missing. Run ./deploy/gcp/build-images.sh first or set DEPLOY_IMAGE_MODE=build." >&2
        exit 1
      fi
      ;;
    auto)
      if ! image_exists "${image_ref}"; then
        echo "Prebuilt image '${image_ref}' was not found. Building images now." >&2
        build_images
      fi
      ;;
  esac
}

resolve_deploy_image_ref() {
  local image_repo="$1"
  local tagged_ref="${image_repo}:${image_tag}"

  ensure_deploy_image "${tagged_ref}" >&2
  validate_deploy_image_reference_mode

  case "${deploy_image_reference_mode}" in
    tag)
      echo "${tagged_ref}"
      ;;
    digest)
      local digest
      digest="$(image_digest "${tagged_ref}")"
      if [[ -z "${digest}" ]]; then
        echo "Artifact Registry returned an empty digest for '${tagged_ref}'. Rebuild the image or set DEPLOY_IMAGE_REFERENCE_MODE=tag as an emergency fallback." >&2
        exit 1
      fi
      echo "${image_repo}@${digest}"
      ;;
  esac
}

secret_exists() {
  gcloud secrets describe "$1" --project "${project_id}" >/dev/null 2>&1
}

secret_has_versions() {
  gcloud secrets versions list "$1" \
    --project "${project_id}" \
    --limit=1 \
    --format='value(state)' | grep -iq '^enabled$'
}

secret_ready() {
  secret_exists "$1" && secret_has_versions "$1"
}

secret_version_ref() {
  local secret_name="$1"

  case "${secret_binding_mode}" in
    latest)
      echo "${secret_name}:latest"
      ;;
    pinned)
      echo "${secret_name}:${secret_binding_version}"
      ;;
  esac
}

configured_live_provider_ids() {
  local configured=()

  if secret_ready "${openai_api_key_secret_name}"; then
    configured+=("openai")
  fi
  if secret_ready "${anthropic_api_key_secret_name}"; then
    configured+=("anthropic")
  fi
  if secret_ready "${google_api_key_secret_name}"; then
    configured+=("gemini")
  fi

  if [[ "${#configured[@]}" -eq 0 ]]; then
    echo ""
    return
  fi

  local IFS=","
  echo "${configured[*]}"
}

configured_live_provider_count() {
  local configured
  configured="$(configured_live_provider_ids)"
  if [[ -z "${configured}" ]]; then
    echo 0
    return
  fi

  awk -F',' '{ print NF }' <<< "${configured}"
}

require_live_provider_posture() {
  validate_provider_mode

  if [[ "${provider_mode}" != "live" ]]; then
    return 0
  fi

  if [[ "${allow_byok_only_live_mode}" == "true" ]]; then
    return 0
  fi

  local configured_count
  configured_count="$(configured_live_provider_count)"

  if [[ "${configured_count}" -lt 1 ]]; then
    echo "PROVIDER_MODE=live requires at least one configured provider secret. Run ./deploy/gcp/provision-provider-secrets.sh first or set ALLOW_BYOK_ONLY_LIVE_MODE=true for an intentional BYOK-only rollout." >&2
    exit 1
  fi

  if [[ "${worker_use_vpc_connector}" == "true" && "${worker_vpc_egress}" == "all-traffic" && "${enable_cloud_nat}" != "true" ]]; then
    echo "PROVIDER_MODE=live with WORKER_USE_VPC_CONNECTOR=true and WORKER_VPC_EGRESS=all-traffic requires ENABLE_CLOUD_NAT=true." >&2
    exit 1
  fi
}

create_or_update_secret() {
  local secret_name="$1"
  local secret_value="$2"

  if ! secret_exists "${secret_name}"; then
    printf "%s" "${secret_value}" | gcloud secrets create "${secret_name}" \
      --data-file=- \
      --replication-policy="automatic" \
      --project "${project_id}" >/dev/null
    return
  fi

  printf "%s" "${secret_value}" | gcloud secrets versions add "${secret_name}" \
    --data-file=- \
    --project "${project_id}" >/dev/null
}

cloudsql_connection_name() {
  gcloud sql instances describe "${cloudsql_instance}" \
    --project "${project_id}" \
    --format='value(connectionName)'
}

cloudsql_private_network() {
  gcloud sql instances describe "${cloudsql_instance}" \
    --project "${project_id}" \
    --format='value(settings.ipConfiguration.privateNetwork)'
}

cloudsql_private_ip() {
  gcloud sql instances describe "${cloudsql_instance}" \
    --project "${project_id}" \
    --format=json | node -e '
      const fs = require("node:fs");
      const body = JSON.parse(fs.readFileSync(0, "utf8"));
      const privateIp = (body.ipAddresses ?? []).find((entry) => entry.type === "PRIVATE")?.ipAddress ?? "";
      process.stdout.write(privateIp);
    '
}

cloudsql_primary_ip() {
  gcloud sql instances describe "${cloudsql_instance}" \
    --project "${project_id}" \
    --format=json | node -e '
      const fs = require("node:fs");
      const body = JSON.parse(fs.readFileSync(0, "utf8"));
      const primaryIp = (body.ipAddresses ?? []).find((entry) => entry.type === "PRIMARY")?.ipAddress ?? "";
      process.stdout.write(primaryIp);
    '
}

cloudsql_connector_enforcement() {
  gcloud sql instances describe "${cloudsql_instance}" \
    --project "${project_id}" \
    --format='value(settings.connectorEnforcement)'
}

cloudsql_private_posture_ready() {
  [[ "$(cloudsql_private_network)" == "$(network_self_link)" ]] \
    && [[ "$(cloudsql_connector_enforcement)" == "NOT_REQUIRED" ]] \
    && [[ -n "$(cloudsql_private_ip)" ]] \
    && [[ -z "$(cloudsql_primary_ip)" ]]
}

wait_for_cloudsql_private_posture() {
  for _ in $(seq 1 60); do
    if cloudsql_private_posture_ready; then
      return 0
    fi
    sleep 10
  done

  echo "Timed out waiting for Cloud SQL instance '${cloudsql_instance}' to reach private-IP posture." >&2
  return 1
}

cloudsql_active_operation_name() {
  gcloud sql operations list \
    --instance "${cloudsql_instance}" \
    --project "${project_id}" \
    --format='value(name)' | head -n 1
}

wait_for_cloudsql_idle() {
  if ! cloudsql_instance_exists; then
    return 0
  fi

  for _ in $(seq 1 60); do
    local operation_name
    operation_name="$(
      gcloud sql operations list \
        --instance "${cloudsql_instance}" \
        --project "${project_id}" \
        --filter='STATUS!=DONE' \
        --limit=1 \
        --format='value(name)'
    )"

    if [[ -z "${operation_name}" ]]; then
      return 0
    fi

    sleep 10
  done

  echo "Timed out waiting for Cloud SQL instance '${cloudsql_instance}' to become idle." >&2
  return 1
}

private_service_connection_ready() {
  local peerings_json
  peerings_json="$(gcloud services vpc-peerings list \
    --network "${vpc_network}" \
    --service servicenetworking.googleapis.com \
    --project "${project_id}" \
    --format=json 2>/dev/null || printf '[]')"

  printf '%s' "${peerings_json}" | EXPECTED_RANGE="${db_private_service_range_name}" node -e '
    const fs = require("node:fs");
    const body = JSON.parse(fs.readFileSync(0, "utf8"));
    const ready = Array.isArray(body) && body.some((entry) =>
      Array.isArray(entry.reservedPeeringRanges) && entry.reservedPeeringRanges.includes(process.env.EXPECTED_RANGE),
    );
    process.exit(ready ? 0 : 1);
  '
}

needs_vpc_networking() {
  [[ "${api_use_vpc_connector}" == "true" || "${worker_use_vpc_connector}" == "true" || "${db_connectivity_mode}" == "private_ip" ]]
}

needs_cloud_nat() {
  [[ "${enable_cloud_nat}" == "true" ]]
}

secret_bindings_csv() {
  local bindings=(
    "FLAUDE_JWT_SECRET=$(secret_version_ref "${jwt_secret_name}")"
    "FLAUDE_DB_URL=$(secret_version_ref "${db_url_secret_name}")"
  )

  if secret_ready "${openai_api_key_secret_name}"; then
    bindings+=("FLAUDE_OPENAI_API_KEY=$(secret_version_ref "${openai_api_key_secret_name}")")
  fi
  if secret_ready "${anthropic_api_key_secret_name}"; then
    bindings+=("FLAUDE_ANTHROPIC_API_KEY=$(secret_version_ref "${anthropic_api_key_secret_name}")")
  fi
  if secret_ready "${google_api_key_secret_name}"; then
    bindings+=("FLAUDE_GOOGLE_GENERATIVE_AI_API_KEY=$(secret_version_ref "${google_api_key_secret_name}")")
  fi

  local IFS=","
  echo "${bindings[*]}"
}

runtime_secret_bindings_csv() {
  local bindings=(
    "FLAUDE_JWT_SECRET=$(secret_version_ref "${jwt_secret_name}")"
    "FLAUDE_DB_URL=$(secret_version_ref "${db_url_secret_name}")"
  )

  if secret_ready "${sandbox_shared_secret_name}"; then
    bindings+=("FLAUDE_SANDBOX_SHARED_SECRET=$(secret_version_ref "${sandbox_shared_secret_name}")")
  fi
  if secret_ready "${openai_api_key_secret_name}"; then
    bindings+=("FLAUDE_OPENAI_API_KEY=$(secret_version_ref "${openai_api_key_secret_name}")")
  fi
  if secret_ready "${anthropic_api_key_secret_name}"; then
    bindings+=("FLAUDE_ANTHROPIC_API_KEY=$(secret_version_ref "${anthropic_api_key_secret_name}")")
  fi
  if secret_ready "${google_api_key_secret_name}"; then
    bindings+=("FLAUDE_GOOGLE_GENERATIVE_AI_API_KEY=$(secret_version_ref "${google_api_key_secret_name}")")
  fi

  local IFS=","
  echo "${bindings[*]}"
}

sandbox_secret_bindings_csv() {
  local bindings=()
  if secret_ready "${sandbox_shared_secret_name}"; then
    bindings+=("FLAUDE_SANDBOX_SHARED_SECRET=$(secret_version_ref "${sandbox_shared_secret_name}")")
  fi

  local IFS=","
  echo "${bindings[*]}"
}

require_secret() {
  if ! secret_exists "$1"; then
    echo "Required secret '$1' does not exist in project ${project_id}." >&2
    exit 1
  fi

  if ! secret_has_versions "$1"; then
    echo "Required secret '$1' exists but has no enabled versions in project ${project_id}." >&2
    exit 1
  fi
}

sandbox_service_url() {
  gcloud run services describe "${sandbox_service}" \
    --project "${project_id}" \
    --region "${region}" \
    --format='value(status.url)'
}

print_env() {
  cat <<EOF
PROJECT_ID=${project_id}
REGION=${region}
REPOSITORY=${repository}
API_SERVICE=${api_service}
WORKER_SERVICE=${worker_service}
SANDBOX_SERVICE=${sandbox_service}
API_SERVICE_ACCOUNT=${api_service_account}
WORKER_SERVICE_ACCOUNT=${worker_service_account}
SANDBOX_SERVICE_ACCOUNT=${sandbox_service_account}
ARTIFACT_BUCKET=${artifact_bucket}
VPC_NETWORK=${vpc_network}
VPC_SUBNET=${vpc_subnet}
VPC_SUBNET_RANGE=${vpc_subnet_range}
VPC_CONNECTOR_NAME=${vpc_connector_name}
VPC_CONNECTOR_RANGE=${vpc_connector_range}
DB_CONNECTIVITY_MODE=${db_connectivity_mode}
DB_PRIVATE_SERVICE_RANGE_NAME=${db_private_service_range_name}
DB_PRIVATE_SERVICE_RANGE_PREFIX_LENGTH=${db_private_service_range_prefix_length}
API_USE_VPC_CONNECTOR=${api_use_vpc_connector}
API_VPC_EGRESS=${api_vpc_egress}
WORKER_USE_VPC_CONNECTOR=${worker_use_vpc_connector}
WORKER_VPC_EGRESS=${worker_vpc_egress}
ENABLE_CLOUD_NAT=${enable_cloud_nat}
CLOUD_NAT_ROUTER_NAME=${cloud_nat_router_name}
CLOUD_NAT_NAME=${cloud_nat_name}
GCS_PREFIX=${gcs_prefix}
PROVIDER_MODE=${provider_mode}
SECRET_BINDING_MODE=${secret_binding_mode}
SECRET_BINDING_VERSION=${secret_binding_version}
ALLOW_BYOK_ONLY_LIVE_MODE=${allow_byok_only_live_mode}
EXECUTION_ADAPTER_KIND=${execution_adapter_kind}
SANDBOX_INGRESS=${sandbox_ingress}
SANDBOX_EXECUTOR_KIND=${sandbox_executor_kind}
SANDBOX_ALLOWLIST_EGRESS=${sandbox_allowlist_egress}
SANDBOX_IDENTITY_AUDIENCE=${sandbox_identity_audience}
JWT_SECRET_NAME=${jwt_secret_name}
DB_URL_SECRET_NAME=${db_url_secret_name}
DB_PASSWORD_SECRET_NAME=${db_password_secret_name}
SANDBOX_SHARED_SECRET_NAME=${sandbox_shared_secret_name}
CLOUDSQL_INSTANCE=${cloudsql_instance}
CLOUDSQL_DATABASE_VERSION=${cloudsql_database_version}
CLOUDSQL_TIER=${cloudsql_tier}
CLOUDSQL_EDITION=${cloudsql_edition}
DB_NAME=${db_name}
DB_USER=${db_user}
OPENAI_API_KEY_SECRET_NAME=${openai_api_key_secret_name}
ANTHROPIC_API_KEY_SECRET_NAME=${anthropic_api_key_secret_name}
GOOGLE_API_KEY_SECRET_NAME=${google_api_key_secret_name}
API_IMAGE=${api_image}
WORKER_IMAGE=${worker_image}
SANDBOX_IMAGE=${sandbox_image}
IMAGE_TAG=${image_tag}
DEPLOY_IMAGE_MODE=${deploy_image_mode}
DEPLOY_IMAGE_REFERENCE_MODE=${deploy_image_reference_mode}
EOF
}
