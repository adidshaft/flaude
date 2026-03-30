#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

ensure_logged_in
validate_db_connectivity_mode
print_env

if ! gcloud compute networks subnets describe "${vpc_subnet}" \
  --region "${region}" \
  --project "${project_id}" >/dev/null 2>&1; then
  if ! gcloud compute networks describe "${vpc_network}" \
    --project "${project_id}" >/dev/null 2>&1; then
    gcloud compute networks create "${vpc_network}" \
      --project "${project_id}" \
      --subnet-mode=custom >/dev/null
  fi

  gcloud compute networks subnets create "${vpc_subnet}" \
    --network "${vpc_network}" \
    --range "${vpc_subnet_range}" \
    --region "${region}" \
    --project "${project_id}" >/dev/null
fi

gcloud compute networks subnets update "${vpc_subnet}" \
  --region "${region}" \
  --project "${project_id}" \
  --enable-private-ip-google-access >/dev/null

if [[ "${db_connectivity_mode}" == "private_ip" ]]; then
  if ! gcloud compute addresses describe "${db_private_service_range_name}" \
    --global \
    --project "${project_id}" >/dev/null 2>&1; then
    gcloud compute addresses create "${db_private_service_range_name}" \
      --global \
      --purpose VPC_PEERING \
      --prefix-length "${db_private_service_range_prefix_length}" \
      --network "${vpc_network}" \
      --project "${project_id}" >/dev/null
  fi

  if ! private_service_connection_ready; then
    gcloud services vpc-peerings connect \
      --network "${vpc_network}" \
      --service servicenetworking.googleapis.com \
      --ranges "${db_private_service_range_name}" \
      --project "${project_id}" >/dev/null
  fi

  for _ in $(seq 1 30); do
    if private_service_connection_ready; then
      echo "Service networking peering is ready for '${db_private_service_range_name}'."
      break
    fi

    sleep 10
  done

  if ! private_service_connection_ready; then
    echo "Timed out waiting for service networking peering on '${db_private_service_range_name}'." >&2
    exit 1
  fi
fi

if ! gcloud compute networks vpc-access connectors describe "${vpc_connector_name}" \
  --region "${region}" \
  --project "${project_id}" >/dev/null 2>&1; then
  gcloud compute networks vpc-access connectors create "${vpc_connector_name}" \
    --network "${vpc_network}" \
    --range "${vpc_connector_range}" \
    --region "${region}" \
    --project "${project_id}" \
    --min-instances 2 \
    --max-instances 3
fi

for _ in $(seq 1 30); do
  connector_state="$(
    gcloud compute networks vpc-access connectors describe "${vpc_connector_name}" \
      --region "${region}" \
      --project "${project_id}" \
      --format='value(state)'
  )"

  if [[ "${connector_state}" == "READY" ]]; then
    echo "VPC connector '${vpc_connector_name}' is ready."
    break
  fi

  if [[ "${connector_state}" == "FAILED" || "${connector_state}" == "ERROR" ]]; then
    echo "VPC connector '${vpc_connector_name}' entered state '${connector_state}'." >&2
    exit 1
  fi

  sleep 10
done

if [[ "${connector_state:-}" != "READY" ]]; then
  echo "Timed out waiting for VPC connector '${vpc_connector_name}' to become ready." >&2
  exit 1
fi

if needs_cloud_nat; then
  if ! gcloud compute routers describe "${cloud_nat_router_name}" \
    --region "${region}" \
    --project "${project_id}" >/dev/null 2>&1; then
    gcloud compute routers create "${cloud_nat_router_name}" \
      --network "${vpc_network}" \
      --region "${region}" \
      --project "${project_id}" >/dev/null
  fi

  if ! gcloud compute routers nats describe "${cloud_nat_name}" \
    --router "${cloud_nat_router_name}" \
    --region "${region}" \
    --project "${project_id}" >/dev/null 2>&1; then
    gcloud compute routers nats create "${cloud_nat_name}" \
      --router "${cloud_nat_router_name}" \
      --region "${region}" \
      --project "${project_id}" \
      --auto-allocate-nat-external-ips \
      --nat-all-subnet-ip-ranges \
      --enable-logging \
      --log-filter ERRORS_ONLY >/dev/null
  fi

  echo "Cloud NAT '${cloud_nat_name}' is ready on router '${cloud_nat_router_name}'."
fi
