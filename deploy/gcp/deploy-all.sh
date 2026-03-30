#!/usr/bin/env bash
set -euo pipefail

root_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
skip_deploy_prereqs="${SKIP_DEPLOY_PREREQS:-0}"
skip_smoke_test="${SKIP_SMOKE_TEST:-0}"

source "${root_dir}/common.sh"
deploy_all_image_mode="${DEPLOY_IMAGE_MODE:-auto}"
original_deploy_image_mode="${deploy_image_mode}"

if [[ "${skip_deploy_prereqs}" != "1" ]]; then
  "${root_dir}/bootstrap.sh"
  "${root_dir}/provision-iam.sh"
  if needs_vpc_networking; then
    "${root_dir}/provision-network.sh"
  fi
  "${root_dir}/provision-sql.sh"
  "${root_dir}/provision-provider-secrets.sh"
fi

deploy_image_mode="${deploy_all_image_mode}"
ensure_deploy_image "${sandbox_image}:${image_tag}"
ensure_deploy_image "${api_image}:${image_tag}"
ensure_deploy_image "${worker_image}:${image_tag}"
deploy_image_mode="${original_deploy_image_mode}"
DEPLOY_IMAGE_MODE=prebuilt "${root_dir}/deploy-sandbox.sh"
DEPLOY_IMAGE_MODE=prebuilt "${root_dir}/deploy-api.sh"
DEPLOY_IMAGE_MODE=prebuilt "${root_dir}/deploy-worker.sh"

if [[ "${skip_smoke_test}" != "1" ]]; then
  "${root_dir}/smoke-test.sh"
fi
