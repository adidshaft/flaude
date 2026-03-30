#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

ensure_logged_in
validate_db_connectivity_mode

print_env

root_password="$(openssl rand -base64 24 | tr -d '\n')"
app_password="$(openssl rand -base64 24 | tr -d '\n')"
sql_network_flag=()
assign_ip_flag=(--assign-ip)
connector_enforcement="REQUIRED"

if [[ "${db_connectivity_mode}" == "private_ip" ]]; then
  if ! gcloud compute networks describe "${vpc_network}" --project "${project_id}" >/dev/null 2>&1; then
    echo "VPC network '${vpc_network}' does not exist. Run ./deploy/gcp/provision-network.sh first." >&2
    exit 1
  fi

  if ! private_service_connection_ready; then
    echo "Service networking peering is not ready for '${db_private_service_range_name}'. Run ./deploy/gcp/provision-network.sh first." >&2
    exit 1
  fi

  sql_network_flag+=(--network "$(network_self_link)")
  assign_ip_flag=(--no-assign-ip)
  connector_enforcement="NOT_REQUIRED"
fi

if ! cloudsql_instance_exists; then
  wait_for_cloudsql_idle
  gcloud sql instances create "${cloudsql_instance}" \
    --project "${project_id}" \
    --database-version "${cloudsql_database_version}" \
    --tier "${cloudsql_tier}" \
    --edition "${cloudsql_edition}" \
    --region "${region}" \
    --storage-size 10 \
    --storage-type SSD \
    "${assign_ip_flag[@]}" \
    --connector-enforcement "${connector_enforcement}" \
    --activation-policy ALWAYS \
    --availability-type ZONAL \
    --maintenance-window-day SAT \
    --maintenance-window-hour 4 \
    --root-password "${root_password}" \
    "${sql_network_flag[@]}" \
    --no-deletion-protection \
    --no-backup >/dev/null
elif [[ "${db_connectivity_mode}" == "private_ip" ]]; then
  current_private_network="$(cloudsql_private_network)"
  current_primary_ip="$(cloudsql_primary_ip)"
  current_private_ip="$(cloudsql_private_ip)"
  current_connector_enforcement="$(cloudsql_connector_enforcement)"

  if [[ "${current_private_network}" == "$(network_self_link)" && "${current_connector_enforcement}" == "${connector_enforcement}" ]]; then
    if [[ -n "${current_private_ip}" && -z "${current_primary_ip}" ]]; then
      :
    else
      wait_for_cloudsql_private_posture || wait_for_cloudsql_idle
    fi
  fi

  current_private_network="$(cloudsql_private_network)"
  current_primary_ip="$(cloudsql_primary_ip)"
  current_private_ip="$(cloudsql_private_ip)"
  current_connector_enforcement="$(cloudsql_connector_enforcement)"

  if [[ "${current_private_network}" != "$(network_self_link)" || -n "${current_primary_ip}" || -z "${current_private_ip}" || "${current_connector_enforcement}" != "${connector_enforcement}" ]]; then
    wait_for_cloudsql_idle
    gcloud sql instances patch "${cloudsql_instance}" \
      --project "${project_id}" \
      --network "$(network_self_link)" \
      --no-assign-ip \
      --connector-enforcement "${connector_enforcement}" \
      --quiet >/dev/null
  fi
fi

wait_for_cloudsql_idle

if ! gcloud sql databases describe "${db_name}" --instance "${cloudsql_instance}" --project "${project_id}" >/dev/null 2>&1; then
  gcloud sql databases create "${db_name}" \
    --instance "${cloudsql_instance}" \
    --project "${project_id}" >/dev/null
fi

if gcloud sql users list --instance "${cloudsql_instance}" --project "${project_id}" --format='value(name)' | rg -x "${db_user}" >/dev/null 2>&1; then
  gcloud sql users set-password "${db_user}" \
    --instance "${cloudsql_instance}" \
    --project "${project_id}" \
    --password "${app_password}" >/dev/null
else
  gcloud sql users create "${db_user}" \
    --instance "${cloudsql_instance}" \
    --project "${project_id}" \
    --password "${app_password}" >/dev/null
fi

connection_name="$(cloudsql_connection_name)"
encoded_password="$(node -p "encodeURIComponent(process.argv[1])" "${app_password}")"
if [[ "${db_connectivity_mode}" == "private_ip" ]]; then
  wait_for_cloudsql_private_posture
  private_ip="$(cloudsql_private_ip)"

  if [[ -z "${private_ip}" ]]; then
    echo "Cloud SQL private IP was not assigned after patching instance '${cloudsql_instance}'." >&2
    exit 1
  fi

  db_url="postgresql://${db_user}:${encoded_password}@${private_ip}:5432/${db_name}?sslmode=disable"
else
  db_url="postgresql://${db_user}:${encoded_password}@/${db_name}?host=/cloudsql/${connection_name}&sslmode=disable"
fi

create_or_update_secret "${db_password_secret_name}" "${app_password}"
create_or_update_secret "${db_url_secret_name}" "${db_url}"

if ! secret_exists "${jwt_secret_name}"; then
  create_or_update_secret "${jwt_secret_name}" "$(openssl rand -base64 32 | tr -d '\n')"
fi

cat <<EOF
Cloud SQL provisioned for project ${project_id}.

INSTANCE=${cloudsql_instance}
CONNECTION_NAME=${connection_name}
DB_CONNECTIVITY_MODE=${db_connectivity_mode}
PRIMARY_IP=$(cloudsql_primary_ip)
PRIVATE_IP=$(cloudsql_private_ip)
DB_NAME=${db_name}
DB_USER=${db_user}
DB_PASSWORD_SECRET_NAME=${db_password_secret_name}
DB_URL_SECRET_NAME=${db_url_secret_name}
JWT_SECRET_NAME=${jwt_secret_name}
EOF
