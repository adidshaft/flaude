#!/usr/bin/env bash
set -euo pipefail

root_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

"${root_dir}/bootstrap.sh"
"${root_dir}/provision-iam.sh"
if [[ "${WORKER_USE_VPC_CONNECTOR:-false}" == "true" ]]; then
  "${root_dir}/provision-network.sh"
fi
"${root_dir}/provision-sql.sh"
"${root_dir}/provision-provider-secrets.sh"
"${root_dir}/build-images.sh"
SKIP_IMAGE_BUILD=1 "${root_dir}/deploy-sandbox.sh"
SKIP_IMAGE_BUILD=1 "${root_dir}/deploy-api.sh"
SKIP_IMAGE_BUILD=1 "${root_dir}/deploy-worker.sh"
"${root_dir}/smoke-test.sh"
