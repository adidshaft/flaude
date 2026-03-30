#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

ensure_logged_in

print_env

upsert_if_present() {
  local secret_name="$1"
  local secret_value="${2:-}"

  if [[ -z "${secret_value}" ]]; then
    echo "Skipping ${secret_name}; no value supplied."
    return
  fi

  create_or_update_secret "${secret_name}" "${secret_value}"
  echo "Stored ${secret_name}."
}

upsert_if_present "${openai_api_key_secret_name}" "${FLAUDE_OPENAI_API_KEY:-}"
upsert_if_present "${anthropic_api_key_secret_name}" "${FLAUDE_ANTHROPIC_API_KEY:-}"
upsert_if_present "${google_api_key_secret_name}" "${FLAUDE_GOOGLE_GENERATIVE_AI_API_KEY:-}"

echo "Provider secret provisioning complete."
