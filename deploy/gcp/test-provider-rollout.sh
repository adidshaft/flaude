#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
tmp_dir="$(mktemp -d)"
trap 'rm -rf "${tmp_dir}"' EXIT

fake_bin="${tmp_dir}/bin"
mkdir -p "${fake_bin}"
log_file="${tmp_dir}/gcloud.log"
provider_file="${tmp_dir}/openai-key.txt"
secret_state_file="${tmp_dir}/openai-ready"
printf 'test-openai-key' > "${provider_file}"

cat > "${fake_bin}/gcloud" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

log_file="${FAKE_GCLOUD_LOG:?}"
printf '%s\n' "$*" >> "${log_file}"

if [[ "${1:-}" == "config" && "${2:-}" == "get-value" && "${3:-}" == "project" ]]; then
  echo "fake-project"
  exit 0
fi

if [[ "${1:-}" == "artifacts" && "${2:-}" == "docker" && "${3:-}" == "images" && "${4:-}" == "describe" ]]; then
  if [[ "$*" == *"--format=value(image_summary.digest)"* ]]; then
    echo "sha256:provider-digest"
    exit 0
  fi
  echo "{}"
  exit 0
fi

if [[ "${1:-}" == "secrets" && "${2:-}" == "describe" ]]; then
  case "${3:-}" in
    flaude-openai-key)
      [[ "${FAKE_OPENAI_SECRET_READY:-0}" == "1" || -f "${FAKE_OPENAI_SECRET_STATE_FILE:-}" ]] && echo "{}" && exit 0
      exit 1
      ;;
    flaude-anthropic-key|flaude-gemini-key)
      exit 1
      ;;
    *)
      echo "{}"
      exit 0
      ;;
  esac
fi

if [[ "${1:-}" == "secrets" && "${2:-}" == "versions" && "${3:-}" == "list" ]]; then
  if [[ "${4:-}" == "flaude-openai-key" && ( "${FAKE_OPENAI_SECRET_READY:-0}" == "1" || -f "${FAKE_OPENAI_SECRET_STATE_FILE:-}" ) ]]; then
    echo "ENABLED"
    exit 0
  fi
  if [[ "${4:-}" == "flaude-anthropic-key" || "${4:-}" == "flaude-gemini-key" ]]; then
    exit 0
  fi
  echo "ENABLED"
  exit 0
fi

if [[ "${1:-}" == "secrets" && "${2:-}" == "create" ]]; then
  if [[ "${3:-}" == "flaude-openai-key" && -n "${FAKE_OPENAI_SECRET_STATE_FILE:-}" ]]; then
    : > "${FAKE_OPENAI_SECRET_STATE_FILE}"
  fi
  echo "created"
  exit 0
fi

if [[ "${1:-}" == "secrets" && "${2:-}" == "versions" && "${3:-}" == "add" ]]; then
  if [[ "${4:-}" == "flaude-openai-key" && -n "${FAKE_OPENAI_SECRET_STATE_FILE:-}" ]]; then
    : > "${FAKE_OPENAI_SECRET_STATE_FILE}"
  fi
  echo "added"
  exit 0
fi

if [[ "${1:-}" == "sql" && "${2:-}" == "instances" && "${3:-}" == "describe" ]]; then
  exit 1
fi

if [[ "${1:-}" == "run" && "${2:-}" == "deploy" ]]; then
  echo "deployed"
  exit 0
fi

if [[ "${1:-}" == "run" && "${2:-}" == "services" && "${3:-}" == "describe" ]]; then
  echo "https://sandbox.example.test"
  exit 0
fi

echo "Unhandled fake gcloud invocation: $*" >&2
exit 1
EOF
chmod +x "${fake_bin}/gcloud"

run_with_fake_gcloud() {
  env \
    PATH="${fake_bin}:$PATH" \
    FAKE_GCLOUD_LOG="${log_file}" \
    FAKE_OPENAI_SECRET_STATE_FILE="${secret_state_file}" \
    PROJECT_ID="fake-project" \
    REGION="us-central1" \
    SKIP_DEPLOY_ENV_FILE="1" \
    EXECUTION_ADAPTER_KIND="local_process" \
    "$@"
}

: > "${log_file}"
missing_output="${tmp_dir}/live-missing.txt"
if run_with_fake_gcloud PROVIDER_MODE=live bash "${repo_root}/deploy/gcp/deploy-api.sh" >"${missing_output}" 2>&1; then
  echo "Expected live deploy to fail without managed provider secrets." >&2
  cat "${missing_output}" >&2
  exit 1
fi
if ! grep -Fq "ALLOW_BYOK_ONLY_LIVE_MODE=true" "${missing_output}"; then
  echo "Expected BYOK override guidance when live deploy lacks managed secrets." >&2
  cat "${missing_output}" >&2
  exit 1
fi

: > "${log_file}"
run_with_fake_gcloud PROVIDER_MODE=live ALLOW_BYOK_ONLY_LIVE_MODE=true bash "${repo_root}/deploy/gcp/deploy-api.sh"
if ! grep -Fq "run deploy flaude-api --image us-central1-docker.pkg.dev/fake-project/flaude/api@sha256:provider-digest" "${log_file}"; then
  echo "Expected live API deploy to pin the Artifact Registry digest." >&2
  cat "${log_file}" >&2
  exit 1
fi

: > "${log_file}"
run_with_fake_gcloud SECRET_BINDING_MODE=pinned SECRET_BINDING_VERSION=11 PROVIDER_MODE=live ALLOW_BYOK_ONLY_LIVE_MODE=true bash "${repo_root}/deploy/gcp/deploy-worker.sh"
if ! grep -Fq "FLAUDE_JWT_SECRET=flaude-jwt-secret:11" "${log_file}" || ! grep -Fq "FLAUDE_DB_URL=flaude-db-url:11" "${log_file}"; then
  echo "Expected pinned secret binding mode to use the requested Secret Manager version." >&2
  cat "${log_file}" >&2
  exit 1
fi

: > "${log_file}"
run_with_fake_gcloud FLAUDE_OPENAI_API_KEY_FILE="${provider_file}" bash "${repo_root}/deploy/gcp/provision-provider-secrets.sh"
if ! grep -Fq "secrets create flaude-openai-key" "${log_file}" && ! grep -Fq "secrets versions add flaude-openai-key" "${log_file}"; then
  echo "Expected provider secret provisioning to store the OpenAI key from *_FILE input." >&2
  cat "${log_file}" >&2
  exit 1
fi
