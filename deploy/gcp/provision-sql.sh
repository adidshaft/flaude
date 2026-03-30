#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

ensure_logged_in

print_env

root_password="$(openssl rand -base64 24 | tr -d '\n')"
app_password="$(openssl rand -base64 24 | tr -d '\n')"

if ! gcloud sql instances describe "${cloudsql_instance}" --project "${project_id}" >/dev/null 2>&1; then
  gcloud sql instances create "${cloudsql_instance}" \
    --project "${project_id}" \
    --database-version "${cloudsql_database_version}" \
    --tier "${cloudsql_tier}" \
    --edition "${cloudsql_edition}" \
    --region "${region}" \
    --storage-size 10 \
    --storage-type SSD \
    --assign-ip \
    --connector-enforcement REQUIRED \
    --activation-policy ALWAYS \
    --availability-type ZONAL \
    --maintenance-window-day SAT \
    --maintenance-window-hour 4 \
    --root-password "${root_password}" \
    --no-deletion-protection \
    --no-backup
fi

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
db_url="postgresql://${db_user}:${encoded_password}@/${db_name}?host=/cloudsql/${connection_name}&sslmode=disable"

create_or_update_secret "${db_password_secret_name}" "${app_password}"
create_or_update_secret "${db_url_secret_name}" "${db_url}"

if ! secret_exists "${jwt_secret_name}"; then
  create_or_update_secret "${jwt_secret_name}" "$(openssl rand -base64 32 | tr -d '\n')"
fi

cat <<EOF
Cloud SQL provisioned for project ${project_id}.

INSTANCE=${cloudsql_instance}
CONNECTION_NAME=${connection_name}
DB_NAME=${db_name}
DB_USER=${db_user}
DB_PASSWORD_SECRET_NAME=${db_password_secret_name}
DB_URL_SECRET_NAME=${db_url_secret_name}
JWT_SECRET_NAME=${jwt_secret_name}
EOF
