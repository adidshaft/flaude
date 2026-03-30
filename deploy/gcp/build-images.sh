#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

ensure_logged_in
build_images

api_digest_ref="${api_image}@$(image_digest "${api_image}:${image_tag}")"
worker_digest_ref="${worker_image}@$(image_digest "${worker_image}:${image_tag}")"
sandbox_digest_ref="${sandbox_image}@$(image_digest "${sandbox_image}:${image_tag}")"

cat <<EOF
Images built for project ${project_id}.

API_IMAGE=${api_image}:${image_tag}
WORKER_IMAGE=${worker_image}:${image_tag}
SANDBOX_IMAGE=${sandbox_image}:${image_tag}
API_IMAGE_DIGEST=${api_digest_ref}
WORKER_IMAGE_DIGEST=${worker_digest_ref}
SANDBOX_IMAGE_DIGEST=${sandbox_digest_ref}
EOF
