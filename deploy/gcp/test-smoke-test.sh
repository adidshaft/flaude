#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
tmp_dir="$(mktemp -d)"
trap 'rm -rf "${tmp_dir}"' EXIT

fake_bin="${tmp_dir}/bin"
mkdir -p "${fake_bin}"
gcloud_log="${tmp_dir}/gcloud.log"
curl_log="${tmp_dir}/curl.log"

cat > "${fake_bin}/gcloud" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

log_file="${FAKE_GCLOUD_LOG:?}"
printf '%s\n' "$*" >> "${log_file}"

if [[ "${1:-}" == "config" && "${2:-}" == "get-value" && "${3:-}" == "project" ]]; then
  echo "fake-project"
  exit 0
fi

if [[ "${1:-}" == "run" && "${2:-}" == "services" && "${3:-}" == "describe" ]]; then
  service_name="${4:-}"
  if [[ "$*" == *"--format=value(status.url)"* ]]; then
    echo "https://api.example.test"
    exit 0
  fi

  if [[ "${service_name}" == "flaude-api" ]]; then
    cat <<JSON
{"metadata":{"annotations":{"run.googleapis.com/ingress":"all"}},"spec":{"template":{"spec":{"serviceAccountName":"flaude-api-sa@fake-project.iam.gserviceaccount.com","containers":[{"image":"us-central1-docker.pkg.dev/fake-project/flaude/api@sha256:fake-digest"}]}}},"status":{"url":"https://api.example.test","conditions":[{"type":"Ready","status":"True"}]}}
JSON
    exit 0
  fi

  if [[ "${service_name}" == "flaude-worker" ]]; then
    cat <<JSON
{"metadata":{"annotations":{"run.googleapis.com/ingress":"internal"}},"spec":{"template":{"spec":{"serviceAccountName":"flaude-worker-sa@fake-project.iam.gserviceaccount.com","containers":[{"image":"us-central1-docker.pkg.dev/fake-project/flaude/worker@sha256:fake-digest"}]}}},"status":{"url":"https://worker.example.test","conditions":[{"type":"Ready","status":"True"}]}}
JSON
    exit 0
  fi
fi

echo "Unhandled fake gcloud invocation: $*" >&2
exit 1
EOF
chmod +x "${fake_bin}/gcloud"

cat > "${fake_bin}/curl" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

log_file="${FAKE_CURL_LOG:?}"
printf '%s\n' "$*" >> "${log_file}"

method="GET"
url=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    -X)
      method="$2"
      shift 2
      ;;
    -H|-d)
      shift 2
      ;;
    --fail|--silent|--show-error)
      shift
      ;;
    *)
      url="$1"
      shift
      ;;
  esac
done

case "${method}:${url}" in
  "GET:https://api.example.test/health")
    cat <<JSON
{"artifactStore":"gcs","database":{"connectivityMode":"connector","driver":"pg","remote":true},"execution":{"adapterKind":"local_process","executorKind":"local_process","remoteServiceConfigured":false},"notifications":{"receiptTracking":true},"ok":true,"runtimeMode":"mock","worker":"external"}
JSON
    ;;
  "GET:https://api.example.test/privacy")
    printf '%s' '<!doctype html><html><head><title>Flaude Privacy Policy</title></head><body><h1>Flaude Privacy Policy</h1></body></html>'
    ;;
  "GET:https://api.example.test/terms")
    printf '%s' '<!doctype html><html><head><title>Flaude Terms of Service</title></head><body><h1>Flaude Terms of Service</h1></body></html>'
    ;;
  "GET:https://api.example.test/account-deletion")
    printf '%s' '<!doctype html><html><head><title>Flaude Account Deletion</title></head><body><h1>Flaude Account Deletion</h1></body></html>'
    ;;
  "POST:https://api.example.test/v1/auth/register")
    cat <<JSON
{"tokens":{"accessToken":"smoke-token"},"currentWorkspaceId":"workspace_smoke","project":{"id":"project_smoke"},"user":{"email":"smoke@example.com"}}
JSON
    ;;
  "GET:https://api.example.test/v1/me")
    cat <<JSON
{"user":{"id":"user_smoke","email":"smoke@example.com"},"currentWorkspaceId":"workspace_smoke"}
JSON
    ;;
  GET:https://api.example.test/v1/catalog/providers*)
    cat <<JSON
{"runtimeMode":"mock","providers":[{"providerId":"mock","readiness":{"available":true,"requestPath":"mock"}}]}
JSON
    ;;
  "POST:https://api.example.test/v1/runs")
    cat <<JSON
{"job":{"id":"job_smoke"}}
JSON
    ;;
  "GET:https://api.example.test/v1/jobs/job_smoke")
    cat <<JSON
{"job":{"status":"succeeded","errorCode":null,"errorMessage":null}}
JSON
    ;;
  "GET:https://api.example.test/v1/jobs/job_smoke/events")
    cat <<JSON
{"events":[{"eventType":"job.completed","payload":{}},{"eventType":"run.log","payload":{"line":"smoke-run-ok"}}]}
JSON
    ;;
  *)
    echo "Unhandled fake curl invocation: ${method} ${url}" >&2
    exit 1
    ;;
esac
EOF
chmod +x "${fake_bin}/curl"

env \
  PATH="${fake_bin}:$PATH" \
  FAKE_GCLOUD_LOG="${gcloud_log}" \
  FAKE_CURL_LOG="${curl_log}" \
  PROJECT_ID="fake-project" \
  REGION="us-central1" \
  SKIP_DEPLOY_ENV_FILE="1" \
  EXECUTION_ADAPTER_KIND="local_process" \
  WORKER_USE_VPC_CONNECTOR="false" \
  API_USE_VPC_CONNECTOR="false" \
  PROVIDER_MODE="mock" \
  bash "${repo_root}/deploy/gcp/smoke-test.sh"

for path in "/privacy" "/terms" "/account-deletion"; do
  if ! grep -Fq -- "https://api.example.test${path}" "${curl_log}"; then
    echo "Expected smoke-test.sh to verify ${path} on the deployed API host." >&2
    cat "${curl_log}" >&2
    exit 1
  fi
done

if ! grep -Fq -- "https://api.example.test/v1/runs" "${curl_log}"; then
  echo "Expected smoke-test.sh to continue exercising the authenticated run path." >&2
  cat "${curl_log}" >&2
  exit 1
fi
