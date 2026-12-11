#!/usr/bin/env bash
# Clean up build output and local Docker images; optionally remove the service from Kubernetes.
#
# Usage: scripts/cleanup.sh [--build] [--docker] [--compose] [--k8s --namespace banking --yes]
#   --build    delete target/ (Maven output)
#   --docker   remove local transaction-service images and dangling images
#   --compose  stop the local docker-compose stack and DELETE its database volume
#   --k8s      delete the Transaction Service resources from the cluster (requires --yes)
#   no option  same as --build
# Exit codes: 0 ok, 2 bad usage, 3 missing tool, 1 other error
set -euo pipefail
# shellcheck source=scripts/common.sh source-path=SCRIPTDIR
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

usage() { sed -n '2,10p' "$0"; }

DO_BUILD=false; DO_DOCKER=false; DO_COMPOSE=false; DO_K8S=false; CONFIRMED=false
NAMESPACE="banking"

[[ $# -eq 0 ]] && DO_BUILD=true
while [[ $# -gt 0 ]]; do
    case "$1" in
        --build)     DO_BUILD=true; shift ;;
        --docker)    DO_DOCKER=true; shift ;;
        --compose)   DO_COMPOSE=true; shift ;;
        --k8s)       DO_K8S=true; shift ;;
        --namespace) NAMESPACE="${2:-}"; shift 2 ;;
        --yes)       CONFIRMED=true; shift ;;
        -h|--help)   usage; exit "$EXIT_OK" ;;
        *)           usage; die "Unknown argument: $1" "$EXIT_USAGE" ;;
    esac
done

if [[ "$DO_BUILD" == "true" ]]; then
    log_info "Removing ${SERVICE_DIR}/target"
    rm -rf -- "${SERVICE_DIR:?}/target"
fi

if [[ "$DO_DOCKER" == "true" ]]; then
    require_cmd docker
    IMAGES="$(docker images --filter "reference=${SERVICE_NAME}" -q | sort -u)"
    if [[ -n "$IMAGES" ]]; then
        log_info "Removing local ${SERVICE_NAME} images"
        # shellcheck disable=SC2086
        docker rmi -f $IMAGES >/dev/null
    else
        log_info "No local ${SERVICE_NAME} images found"
    fi
    docker image prune -f >/dev/null
    log_info "Dangling images pruned"
fi

if [[ "$DO_COMPOSE" == "true" ]]; then
    require_cmd docker
    log_info "Stopping docker compose stack and removing volumes"
    (cd "$SERVICE_DIR" && docker compose down -v --remove-orphans)
fi

if [[ "$DO_K8S" == "true" ]]; then
    validate_namespace "$NAMESPACE"
    require_cmd kubectl
    [[ "$CONFIRMED" == "true" ]] || die "Refusing to delete Kubernetes resources without --yes" "$EXIT_USAGE"
    log_warn "Deleting ${SERVICE_NAME} resources from namespace ${NAMESPACE} (namespace itself is kept)"
    for kind in ingress hpa service deployment networkpolicy configmap/transaction-service-config \
                secret/transaction-service-secret serviceaccount; do
        case "$kind" in
            */*) kubectl -n "$NAMESPACE" delete "$kind" --ignore-not-found ;;
            *)   kubectl -n "$NAMESPACE" delete "$kind" "$SERVICE_NAME" --ignore-not-found ;;
        esac
    done
fi

log_info "Cleanup complete"
