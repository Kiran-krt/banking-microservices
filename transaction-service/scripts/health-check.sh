#!/usr/bin/env bash
# Check that Transaction Service is healthy, with retries.
#
# Usage:
#   scripts/health-check.sh --url http://localhost:8080           # check a URL directly
#   scripts/health-check.sh --k8s [--namespace banking]           # check inside the cluster via port-forward
# Options: --retries 10  --interval 6  (seconds between attempts)
# Checks /actuator/health/readiness (app + database) and expects HTTP 200 with "UP".
# Exit codes: 0 healthy, 2 bad usage, 3 missing tool, 4 unhealthy
set -euo pipefail
# shellcheck source=scripts/common.sh source-path=SCRIPTDIR
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

usage() { sed -n '2,9p' "$0"; }

BASE_URL=""
USE_K8S=false
NAMESPACE="banking"
RETRIES=10
INTERVAL=6
PF_PID=""

while [[ $# -gt 0 ]]; do
    case "$1" in
        --url)       BASE_URL="${2:-}"; shift 2 ;;
        --k8s)       USE_K8S=true; shift ;;
        --namespace) NAMESPACE="${2:-}"; shift 2 ;;
        --retries)   RETRIES="${2:-}"; shift 2 ;;
        --interval)  INTERVAL="${2:-}"; shift 2 ;;
        -h|--help)   usage; exit "$EXIT_OK" ;;
        *)           usage; die "Unknown argument: $1" "$EXIT_USAGE" ;;
    esac
done

[[ "$RETRIES" =~ ^[1-9][0-9]*$ ]] || die "--retries must be a positive number" "$EXIT_USAGE"
[[ "$INTERVAL" =~ ^[1-9][0-9]*$ ]] || die "--interval must be a positive number" "$EXIT_USAGE"
if [[ "$USE_K8S" == "true" && -n "$BASE_URL" ]]; then die "Use either --url or --k8s, not both" "$EXIT_USAGE"; fi
if [[ "$USE_K8S" == "false" && -z "$BASE_URL" ]]; then usage; die "Either --url or --k8s is required" "$EXIT_USAGE"; fi

require_cmd curl

# shellcheck disable=SC2317  # invoked via trap
cleanup() {
    if [[ -n "$PF_PID" ]]; then
        kill "$PF_PID" >/dev/null 2>&1 || true
    fi
}
trap cleanup EXIT

if [[ "$USE_K8S" == "true" ]]; then
    validate_namespace "$NAMESPACE"
    require_cmd kubectl
    LOCAL_PORT=18080
    log_info "Port-forwarding svc/${SERVICE_NAME} in ${NAMESPACE} to localhost:${LOCAL_PORT}"
    kubectl -n "$NAMESPACE" port-forward "svc/${SERVICE_NAME}" "${LOCAL_PORT}:80" >/dev/null 2>&1 &
    PF_PID=$!
    sleep 3
    kill -0 "$PF_PID" 2>/dev/null || die "kubectl port-forward failed" "$EXIT_HEALTH_CHECK_FAILED"
    BASE_URL="http://localhost:${LOCAL_PORT}"
fi

BASE_URL="${BASE_URL%/}"
[[ "$BASE_URL" =~ ^https?:// ]] || die "URL must start with http:// or https://" "$EXIT_USAGE"
HEALTH_URL="${BASE_URL}/actuator/health/readiness"

for ((attempt = 1; attempt <= RETRIES; attempt++)); do
    BODY="$(curl -sS --max-time 5 -w $'\n%{http_code}' "$HEALTH_URL" 2>/dev/null || true)"
    CODE="${BODY##*$'\n'}"
    if [[ "$CODE" == "200" && "$BODY" == *'"UP"'* ]]; then
        log_info "Healthy: ${HEALTH_URL} (attempt ${attempt}/${RETRIES})"
        exit "$EXIT_OK"
    fi
    log_warn "Not healthy yet (HTTP ${CODE:-none}), attempt ${attempt}/${RETRIES}; retrying in ${INTERVAL}s"
    sleep "$INTERVAL"
done

die "Service is unhealthy after ${RETRIES} attempts: ${HEALTH_URL}" "$EXIT_HEALTH_CHECK_FAILED"
