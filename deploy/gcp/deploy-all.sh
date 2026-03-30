#!/usr/bin/env bash
set -euo pipefail

root_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

"${root_dir}/bootstrap.sh"
"${root_dir}/provision-iam.sh"
"${root_dir}/provision-sql.sh"
"${root_dir}/provision-provider-secrets.sh"
"${root_dir}/deploy-api.sh"
"${root_dir}/deploy-worker.sh"
"${root_dir}/smoke-test.sh"
