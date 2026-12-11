#!/usr/bin/env bash
# Roll Transaction Service back to a previous Kubernetes revision.
#
# Usage: scripts/rollback.sh [--namespace banking] [--to-revision N] [--timeout 300s]
#   --to-revision  specific revision (see: kubectl rollout history deployment/transaction-service -n banking)
#                  default: the immediately previous revision
# Exit codes: 0 ok, 2 bad usage, 3 missing tool, 5 rollback did not become healthy, 1 other error
set -euo pipefail
# shellcheck source=scripts/common.sh source-path=SCRIPTDIR
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

usage() { sed -n '2,7p' "$0"; }

NAMESPACE="banking"
REVISION=""
TIMEOUT="300s"

while [[ $# -gt 0 ]]; do
    case "$1" in
        --namespace)   NAMESPACE="${2:-}"; shift 2 ;;
        --to-revision) REVISION="${2:-}"; shift 2 ;;
        --timeout)     TIMEOUT="${2:-}"; shift 2 ;;
        -h|--help)     usage; exit "$EXIT_OK" ;;
        *)             usage; die "Unknown argument: $1" "$EXIT_USAGE" ;;
    esac
done

validate_namespace "$NAMESPACE"
[[ -z "$REVISION" || "$REVISION" =~ ^[0-9]+$ ]] || die "--to-revision must be a number" "$EXIT_USAGE"
[[ "$TIMEOUT" =~ ^[0-9]+[smh]$ ]] || die "Invalid --timeout '${TIMEOUT}'" "$EXIT_USAGE"

require_cmd kubectl
kubectl -n "$NAMESPACE" get deployment "$SERVICE_NAME" >/dev/null 2>&1 \
    || die "Deployment ${SERVICE_NAME} not found in namespace ${NAMESPACE}"

log_info "Rollout history:"
kubectl -n "$NAMESPACE" rollout history deployment/"$SERVICE_NAME"

UNDO_ARGS=()
if [[ -n "$REVISION" ]]; then
    UNDO_ARGS+=(--to-revision="$REVISION")
    log_warn "Rolling back ${SERVICE_NAME} to revision ${REVISION}"
else
    log_warn "Rolling back ${SERVICE_NAME} to the previous revision"
fi

kubectl -n "$NAMESPACE" rollout undo deployment/"$SERVICE_NAME" "${UNDO_ARGS[@]}"

if kubectl -n "$NAMESPACE" rollout status deployment/"$SERVICE_NAME" --timeout="$TIMEOUT"; then
    IMAGE="$(kubectl -n "$NAMESPACE" get deployment "$SERVICE_NAME" -o jsonpath='{.spec.template.spec.containers[0].image}')"
    log_info "Rollback successful. Running image: ${IMAGE}"
else
    die "Rollback rollout did not become healthy within ${TIMEOUT}" "$EXIT_DEPLOY_FAILED"
fi
