#!/usr/bin/env bash
# Build the Transaction Service Docker image.
#
# Usage: scripts/docker-build.sh <image-tag> [image-name]
#   image-tag   e.g. 1.0.0 or the git commit SHA (required)
#   image-name  default: transaction-service
# Exit codes: 0 ok, 2 bad usage, 3 missing tool, 1 build failure
set -euo pipefail
# shellcheck source=scripts/common.sh source-path=SCRIPTDIR
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

[[ $# -ge 1 ]] || { sed -n '2,7p' "$0"; die "Missing <image-tag>" "$EXIT_USAGE"; }
IMAGE_TAG="$1"
IMAGE_NAME="${2:-$SERVICE_NAME}"
validate_tag "$IMAGE_TAG"

require_cmd docker
docker info >/dev/null 2>&1 || die "Docker daemon is not running" "$EXIT_MISSING_DEPENDENCY"

GIT_COMMIT="$(git -C "$SERVICE_DIR" rev-parse --short HEAD 2>/dev/null || echo unknown)"

log_info "Building ${IMAGE_NAME}:${IMAGE_TAG} (commit ${GIT_COMMIT})"
DOCKER_BUILDKIT=1 docker build \
    --pull \
    --build-arg "APP_VERSION=${IMAGE_TAG}" \
    --build-arg "GIT_COMMIT=${GIT_COMMIT}" \
    --tag "${IMAGE_NAME}:${IMAGE_TAG}" \
    "$SERVICE_DIR"

SIZE="$(docker image inspect "${IMAGE_NAME}:${IMAGE_TAG}" --format '{{.Size}}')"
log_info "Image built: ${IMAGE_NAME}:${IMAGE_TAG} ($((SIZE / 1024 / 1024)) MB)"
