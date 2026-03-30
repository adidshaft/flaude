#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

ensure_logged_in

api_url="$(gcloud run services describe "${api_service}" \
  --project "${project_id}" \
  --region "${region}" \
  --format='value(status.url)')"

if [[ -z "${api_url}" ]]; then
  echo "API service URL not found. Deploy the API first." >&2
  exit 1
fi

echo "API URL: ${api_url}"
curl --fail --silent --show-error "${api_url}/health" | tee /dev/stderr >/dev/null
