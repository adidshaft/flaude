#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

ensure_logged_in

print_env

resolve_secret_value() {
  local direct_var_name="$1"
  local file_var_name="$2"
  local direct_value="${!direct_var_name:-}"
  local file_path="${!file_var_name:-}"

  if [[ -n "${direct_value}" && -n "${file_path}" ]]; then
    echo "Set only one of ${direct_var_name} or ${file_var_name}." >&2
    exit 1
  fi

  if [[ -n "${direct_value}" ]]; then
    printf "%s" "${direct_value}"
    return
  fi

  if [[ -z "${file_path}" ]]; then
    return
  fi

  if [[ ! -f "${file_path}" ]]; then
    echo "Provider secret file '${file_path}' from ${file_var_name} was not found." >&2
    exit 1
  fi

  cat "${file_path}"
}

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

upsert_if_present "${openai_api_key_secret_name}" "$(resolve_secret_value "FLAUDE_OPENAI_API_KEY" "FLAUDE_OPENAI_API_KEY_FILE")"
upsert_if_present "${anthropic_api_key_secret_name}" "$(resolve_secret_value "FLAUDE_ANTHROPIC_API_KEY" "FLAUDE_ANTHROPIC_API_KEY_FILE")"
upsert_if_present "${google_api_key_secret_name}" "$(resolve_secret_value "FLAUDE_GOOGLE_GENERATIVE_AI_API_KEY" "FLAUDE_GOOGLE_GENERATIVE_AI_API_KEY_FILE")"

echo "Provider secret provisioning complete. Ready managed providers: $(configured_live_provider_count)/3 ($(configured_live_provider_ids))"
