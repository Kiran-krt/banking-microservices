#!/usr/bin/env bash
# Deploy Transaction Service to Kubernetes (Amazon EKS).
#
# Usage: scripts/deploy.sh --image <image-uri> [--namespace banking] [--timeout 300s]
#                          [--with-ingress] [--auto-rollback] [--dry-run]
#   --image          full image reference, e.g. 123456789012.dkr.ecr.ap-south-1.amazonaws.com/banking/transaction-service@sha256:...
#   --namespace      target namespace (default: banking)
#   --timeout        how long to wait for the rollout (default: 300s)
#   --with-ingress   also apply k8s/ingress.yaml (creates a billable AWS ALB)
#   --auto-rollback  run rollback.sh automatically if the rollout fails
#   --dry-run        validate manifests with the API server without changing anything
#
# kubectl must already point at the EKS cluster (aws eks update-kubeconfig ...).
# Secret: if DB_USERNAME, DB_PASSWORD, API_ADMIN_USERNAME, API_ADMIN_PASSWORD, API_READER_USERNAME,
# API_READER_PASSWORD, ACCOUNT_SERVICE_USERNAME and ACCOUNT_SERVICE_PASSWORD are exported, the secret is created/updated from them; otherwise it must already exist.
# Exit codes: 0 ok, 2 bad usage, 3 missing tool, 5 rollout failed, 1 other error
set -euo pipefail
# shellcheck source=scripts/common.sh source-path=SCRIPTDIR
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

usage() { sed -n '2,18p' "$0"; }

IMAGE=""
NAMESPACE="banking"
TIMEOUT="300s"
WITH_INGRESS=false
AUTO_ROLLBACK=false
DRY_RUN=false

while [[ $# -gt 0 ]]; do
    case "$1" in
        --image)         IMAGE="${2:-}"; shift 2 ;;
        --namespace)     NAMESPACE="${2:-}"; shift 2 ;;
        --timeout)       TIMEOUT="${2:-}"; shift 2 ;;
        --with-ingress)  WITH_INGRESS=true; shift ;;
        --auto-rollback) AUTO_ROLLBACK=true; shift ;;
        --dry-run)       DRY_RUN=true; shift ;;
        -h|--help)       usage; exit "$EXIT_OK" ;;
        *)               usage; die "Unknown argument: $1" "$EXIT_USAGE" ;;
    esac
done

[[ -n "$IMAGE" ]] || { usage; die "--image is required" "$EXIT_USAGE"; }
[[ "$IMAGE" =~ ^[a-z0-9./_:@-]+$ ]] || die "Invalid image reference: ${IMAGE}" "$EXIT_USAGE"
[[ "$TIMEOUT" =~ ^[0-9]+[smh]$ ]] || die "Invalid --timeout '${TIMEOUT}' (example: 300s)" "$EXIT_USAGE"
validate_namespace "$NAMESPACE"

require_cmd kubectl
K8S_DIR="${SERVICE_DIR}/k8s"
KUBECTL_APPLY=(kubectl apply)
[[ "$DRY_RUN" == "true" ]] && KUBECTL_APPLY+=(--dry-run=server)

kubectl cluster-info >/dev/null 2>&1 || die "Cannot reach the Kubernetes cluster. Check your kubeconfig." "$EXIT_MISSING_DEPENDENCY"
log_info "Context: $(kubectl config current-context) | namespace: ${NAMESPACE} | image: ${IMAGE} | dry-run: ${DRY_RUN}"

# Render a manifest: set the namespace and the image, then apply it
apply_manifest() {
    local file="$1"
    [[ -f "${K8S_DIR}/${file}" ]] || die "Manifest not found: ${K8S_DIR}/${file}"
    log_info "Applying ${file}"
    sed -e "s#namespace: banking#namespace: ${NAMESPACE}#g" \
        -e "s#^  name: banking\$#  name: ${NAMESPACE}#" \
        -e "s#IMAGE_PLACEHOLDER#${IMAGE}#g" \
        "${K8S_DIR}/${file}" | "${KUBECTL_APPLY[@]}" -f -
}

apply_manifest namespace.yaml
apply_manifest serviceaccount.yaml
apply_manifest configmap.yaml

# --- Secret: never applied from Git (secret.yaml is only a template) ---
SECRET_VARS=(DB_USERNAME DB_PASSWORD API_ADMIN_USERNAME API_ADMIN_PASSWORD API_READER_USERNAME API_READER_PASSWORD
             ACCOUNT_SERVICE_USERNAME ACCOUNT_SERVICE_PASSWORD)
all_set=true
for v in "${SECRET_VARS[@]}"; do [[ -n "${!v:-}" ]] || all_set=false; done

if [[ "$all_set" == "true" ]]; then
    log_info "Creating/updating secret transaction-service-secret from environment variables"
    # Values are passed through a file descriptor, never as command-line arguments (visible in "ps")
    kubectl -n "$NAMESPACE" create secret generic transaction-service-secret \
        --from-env-file=<(for v in "${SECRET_VARS[@]}"; do printf '%s=%s\n' "$v" "${!v}"; done) \
        --dry-run=client -o yaml | "${KUBECTL_APPLY[@]}" -f - >/dev/null
elif kubectl -n "$NAMESPACE" get secret transaction-service-secret >/dev/null 2>&1; then
    log_info "Using existing secret transaction-service-secret"
elif [[ "$DRY_RUN" == "true" ]]; then
    log_warn "Secret transaction-service-secret does not exist yet (ignored in dry-run)"
else
    die "Secret transaction-service-secret is missing. Export the secret variables or create it first (see k8s/secret.yaml)." "$EXIT_USAGE"
fi

# Remember the current revision so Jenkins / rollback.sh can return to it
mkdir -p "${SERVICE_DIR}/target"
PREVIOUS_REVISION="$(kubectl -n "$NAMESPACE" get deployment "$SERVICE_NAME" \
    -o jsonpath='{.metadata.annotations.deployment\.kubernetes\.io/revision}' 2>/dev/null || true)"
echo "${PREVIOUS_REVISION}" > "${SERVICE_DIR}/target/previous-revision.txt"
log_info "Previous revision: ${PREVIOUS_REVISION:-none (first deployment)}"

apply_manifest deployment.yaml
apply_manifest service.yaml
apply_manifest hpa.yaml
apply_manifest networkpolicy.yaml
if [[ "$WITH_INGRESS" == "true" ]]; then
    apply_manifest ingress.yaml
else
    log_info "Skipping ingress.yaml (use --with-ingress to create the ALB)"
fi

if [[ "$DRY_RUN" == "true" ]]; then
    log_info "Dry run complete - no changes were made"
    exit "$EXIT_OK"
fi

kubectl -n "$NAMESPACE" annotate deployment "$SERVICE_NAME" \
    kubernetes.io/change-cause="deploy ${IMAGE}" --overwrite >/dev/null

log_info "Waiting for rollout (timeout ${TIMEOUT})"
if kubectl -n "$NAMESPACE" rollout status deployment/"$SERVICE_NAME" --timeout="$TIMEOUT"; then
    log_info "Deployment successful"
    kubectl -n "$NAMESPACE" get pods -l app.kubernetes.io/name="$SERVICE_NAME" -o wide
    exit "$EXIT_OK"
fi

log_error "Rollout did not complete within ${TIMEOUT}"
kubectl -n "$NAMESPACE" get pods -l app.kubernetes.io/name="$SERVICE_NAME" || true
kubectl -n "$NAMESPACE" get events --sort-by=.lastTimestamp | tail -n 20 || true

if [[ "$AUTO_ROLLBACK" == "true" ]]; then
    log_warn "Auto-rollback enabled - rolling back"
    "${SCRIPT_DIR}/rollback.sh" --namespace "$NAMESPACE" || true
fi
exit "$EXIT_DEPLOY_FAILED"
