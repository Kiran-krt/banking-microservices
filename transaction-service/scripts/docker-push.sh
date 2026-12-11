#!/usr/bin/env bash
# Tag and push the local image to Amazon ECR.
# The ECR repository must already exist (created by Terraform) - this script never creates AWS resources.
#
# Usage: scripts/docker-push.sh <image-tag>
# Required env: AWS_REGION, AWS_ACCOUNT_ID
# Optional env: ECR_REPOSITORY (default: banking/transaction-service), LOCAL_IMAGE (default: transaction-service)
# AWS credentials come from the environment / instance role / Jenkins - never from this script.
# Output: the pushed image URI with its immutable digest is written to target/image-uri.txt
# Exit codes: 0 ok, 2 bad usage, 3 missing tool, 1 push failure
set -euo pipefail
# shellcheck source=scripts/common.sh source-path=SCRIPTDIR
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

[[ $# -ge 1 ]] || { sed -n '2,10p' "$0"; die "Missing <image-tag>" "$EXIT_USAGE"; }
IMAGE_TAG="$1"
validate_tag "$IMAGE_TAG"

require_cmd docker aws
require_env AWS_REGION AWS_ACCOUNT_ID
[[ "$AWS_ACCOUNT_ID" =~ ^[0-9]{12}$ ]] || die "AWS_ACCOUNT_ID must be 12 digits" "$EXIT_USAGE"

ECR_REPOSITORY="${ECR_REPOSITORY:-banking/transaction-service}"
LOCAL_IMAGE="${LOCAL_IMAGE:-$SERVICE_NAME}"
REGISTRY="${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
REMOTE_IMAGE="${REGISTRY}/${ECR_REPOSITORY}:${IMAGE_TAG}"

docker image inspect "${LOCAL_IMAGE}:${IMAGE_TAG}" >/dev/null 2>&1 \
    || die "Local image ${LOCAL_IMAGE}:${IMAGE_TAG} not found. Run scripts/docker-build.sh first."

log_info "Checking ECR repository '${ECR_REPOSITORY}' exists in ${AWS_REGION}"
aws ecr describe-repositories --region "$AWS_REGION" --repository-names "$ECR_REPOSITORY" >/dev/null \
    || die "ECR repository '${ECR_REPOSITORY}' not found or access denied"

log_info "Logging in to ${REGISTRY}"
aws ecr get-login-password --region "$AWS_REGION" \
    | docker login --username AWS --password-stdin "$REGISTRY" >/dev/null

log_info "Pushing ${REMOTE_IMAGE}"
docker tag "${LOCAL_IMAGE}:${IMAGE_TAG}" "$REMOTE_IMAGE"
docker push "$REMOTE_IMAGE"

DIGEST="$(aws ecr describe-images --region "$AWS_REGION" --repository-name "$ECR_REPOSITORY" \
    --image-ids "imageTag=${IMAGE_TAG}" --query 'imageDetails[0].imageDigest' --output text)"
IMAGE_URI="${REGISTRY}/${ECR_REPOSITORY}@${DIGEST}"

mkdir -p "${SERVICE_DIR}/target"
echo "$IMAGE_URI" > "${SERVICE_DIR}/target/image-uri.txt"
docker logout "$REGISTRY" >/dev/null 2>&1 || true

log_info "Push successful: ${IMAGE_URI}"
