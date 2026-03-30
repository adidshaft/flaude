#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

ensure_logged_in
build_images

cat <<EOF
Images built for project ${project_id}.

API_IMAGE=${api_image}:${image_tag}
WORKER_IMAGE=${worker_image}:${image_tag}
SANDBOX_IMAGE=${sandbox_image}:${image_tag}
EOF
