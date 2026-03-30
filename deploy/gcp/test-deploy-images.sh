#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
tmp_dir="$(mktemp -d)"
trap 'rm -rf "${tmp_dir}"' EXIT

fake_bin="${tmp_dir}/bin"
mkdir -p "${fake_bin}"
log_file="${tmp_dir}/gcloud.log"
build_state_file="${tmp_dir}/image-built"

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
  if [[ "${FAKE_MISSING_IMAGE:-0}" == "1" && ! -f "${FAKE_BUILD_STATE_FILE:-}" ]]; then
    exit 1
  fi
  if [[ "$*" == *"--format=value(image_summary.digest)"* ]]; then
    echo "sha256:fake-digest"
    exit 0
  fi
  echo "{}"
  exit 0
fi

if [[ "${1:-}" == "builds" && "${2:-}" == "submit" ]]; then
  if [[ -n "${FAKE_BUILD_STATE_FILE:-}" ]]; then
    : > "${FAKE_BUILD_STATE_FILE}"
  fi
  echo "build submitted"
  exit 0
fi

if [[ "${1:-}" == "secrets" && "${2:-}" == "describe" ]]; then
  if [[ "${4:-}" =~ ^flaude-(openai|anthropic|gemini)-key$ ]]; then
    if [[ "${FAKE_PROVIDER_SECRETS:-all}" != "all" && "${FAKE_PROVIDER_SECRETS:-}" != *"${4}"* ]]; then
      exit 1
    fi
  fi
  echo "{}"
  exit 0
fi

if [[ "${1:-}" == "secrets" && "${2:-}" == "versions" && "${3:-}" == "list" ]]; then
  if [[ "${4:-}" =~ ^flaude-(openai|anthropic|gemini)-key$ ]]; then
    if [[ "${FAKE_PROVIDER_SECRETS:-all}" != "all" && "${FAKE_PROVIDER_SECRETS:-}" != *"${4}"* ]]; then
      exit 1
    fi
  fi
  echo "ENABLED"
  exit 0
fi

if [[ "${1:-}" == "sql" && "${2:-}" == "instances" && "${3:-}" == "describe" ]]; then
  exit 1
fi

if [[ "${1:-}" == "run" && "${2:-}" == "deploy" ]]; then
  echo "deployed"
  exit 0
fi

if [[ "${1:-}" == "run" && "${2:-}" == "services" && "${3:-}" == "add-iam-policy-binding" ]]; then
  echo "binding added"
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
    FAKE_BUILD_STATE_FILE="${build_state_file}" \
    PROJECT_ID="fake-project" \
    REGION="us-central1" \
    SKIP_DEPLOY_ENV_FILE="1" \
    EXECUTION_ADAPTER_KIND="${EXECUTION_ADAPTER_KIND:-local_process}" \
    "$@"
}

assert_log_contains() {
  local pattern="$1"

  if ! grep -Fq -- "${pattern}" "${log_file}"; then
    echo "Expected log to contain '${pattern}'." >&2
    cat "${log_file}" >&2
    exit 1
  fi
}

assert_log_not_contains() {
  local pattern="$1"

  if grep -Fq -- "${pattern}" "${log_file}"; then
    echo "Expected log to omit '${pattern}'." >&2
    cat "${log_file}" >&2
    exit 1
  fi
}

: > "${log_file}"
rm -f "${build_state_file}"
run_with_fake_gcloud bash "${repo_root}/deploy/gcp/deploy-api.sh"
assert_log_contains "artifacts docker images describe us-central1-docker.pkg.dev/fake-project/flaude/api:"
assert_log_contains "run deploy flaude-api --image us-central1-docker.pkg.dev/fake-project/flaude/api@sha256:fake-digest"
assert_log_not_contains "builds submit"

: > "${log_file}"
rm -f "${build_state_file}"
run_with_fake_gcloud DEPLOY_IMAGE_MODE=build bash "${repo_root}/deploy/gcp/deploy-worker.sh"
assert_log_contains "builds submit"
assert_log_contains "run deploy flaude-worker --image us-central1-docker.pkg.dev/fake-project/flaude/worker@sha256:fake-digest"

: > "${log_file}"
rm -f "${build_state_file}"
run_with_fake_gcloud SECRET_BINDING_MODE=pinned SECRET_BINDING_VERSION=7 bash "${repo_root}/deploy/gcp/deploy-sandbox.sh"
assert_log_contains "run deploy flaude-sandbox --image us-central1-docker.pkg.dev/fake-project/flaude/sandbox@sha256:fake-digest"
assert_log_contains "FLAUDE_SANDBOX_SHARED_SECRET=flaude-sandbox-shared-secret:7"

: > "${log_file}"
rm -f "${build_state_file}"
missing_output="${tmp_dir}/missing-output.txt"
if run_with_fake_gcloud FAKE_MISSING_IMAGE=1 DEPLOY_IMAGE_MODE=prebuilt bash "${repo_root}/deploy/gcp/deploy-sandbox.sh" >"${missing_output}" 2>&1; then
  echo "Expected deploy-sandbox.sh to fail when the prebuilt image is missing." >&2
  cat "${missing_output}" >&2
  exit 1
fi
assert_log_not_contains "builds submit"
if ! grep -Fq "Run ./deploy/gcp/build-images.sh first" "${missing_output}"; then
  echo "Expected missing-image guidance in deploy-sandbox.sh failure output." >&2
  cat "${missing_output}" >&2
  exit 1
fi

: > "${log_file}"
rm -f "${build_state_file}"
run_with_fake_gcloud SKIP_DEPLOY_PREREQS=1 SKIP_SMOKE_TEST=1 bash "${repo_root}/deploy/gcp/deploy-all.sh"
assert_log_not_contains "builds submit"
assert_log_contains "run deploy flaude-api --image us-central1-docker.pkg.dev/fake-project/flaude/api@sha256:fake-digest"
assert_log_contains "run deploy flaude-worker --image us-central1-docker.pkg.dev/fake-project/flaude/worker@sha256:fake-digest"
assert_log_contains "run deploy flaude-sandbox --image us-central1-docker.pkg.dev/fake-project/flaude/sandbox@sha256:fake-digest"

: > "${log_file}"
rm -f "${build_state_file}"
run_with_fake_gcloud FAKE_MISSING_IMAGE=1 SKIP_DEPLOY_PREREQS=1 SKIP_SMOKE_TEST=1 bash "${repo_root}/deploy/gcp/deploy-all.sh"
assert_log_contains "builds submit"

: > "${log_file}"
rm -f "${build_state_file}"
live_missing_output="${tmp_dir}/live-missing-output.txt"
if run_with_fake_gcloud PROVIDER_MODE=live FAKE_PROVIDER_SECRETS=none bash "${repo_root}/deploy/gcp/deploy-api.sh" >"${live_missing_output}" 2>&1; then
  echo "Expected deploy-api.sh to fail when live mode has no provider secrets." >&2
  cat "${live_missing_output}" >&2
  exit 1
fi
if ! grep -Fq "requires at least one configured provider secret" "${live_missing_output}"; then
  echo "Expected live-mode secret guidance in deploy-api.sh failure output." >&2
  cat "${live_missing_output}" >&2
  exit 1
fi

: > "${log_file}"
rm -f "${build_state_file}"
live_nat_output="${tmp_dir}/live-nat-output.txt"
if run_with_fake_gcloud PROVIDER_MODE=live FAKE_PROVIDER_SECRETS=flaude-openai-key ENABLE_CLOUD_NAT=false WORKER_USE_VPC_CONNECTOR=true WORKER_VPC_EGRESS=all-traffic bash "${repo_root}/deploy/gcp/deploy-worker.sh" >"${live_nat_output}" 2>&1; then
  echo "Expected deploy-worker.sh to fail when live mode disables Cloud NAT on all-traffic VPC egress." >&2
  cat "${live_nat_output}" >&2
  exit 1
fi
if ! grep -Fq "requires ENABLE_CLOUD_NAT=true" "${live_nat_output}"; then
  echo "Expected Cloud NAT guidance in deploy-worker.sh failure output." >&2
  cat "${live_nat_output}" >&2
  exit 1
fi

: > "${log_file}"
rm -f "${build_state_file}"
invalid_mode_output="${tmp_dir}/invalid-mode-output.txt"
if run_with_fake_gcloud SECRET_BINDING_MODE=forever bash "${repo_root}/deploy/gcp/deploy-api.sh" >"${invalid_mode_output}" 2>&1; then
  echo "Expected deploy-api.sh to fail on unsupported secret binding mode." >&2
  cat "${invalid_mode_output}" >&2
  exit 1
fi
if ! grep -Fq "Unsupported SECRET_BINDING_MODE='forever'" "${invalid_mode_output}"; then
  echo "Expected secret binding mode guidance in deploy-api.sh failure output." >&2
  cat "${invalid_mode_output}" >&2
  exit 1
fi
