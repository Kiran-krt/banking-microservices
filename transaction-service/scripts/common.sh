#!/usr/bin/env bash
# Shared helpers sourced by every script in this folder (logging, checks, error trap).
# Not meant to be executed directly.

# Fail fast: exit on error, on unset variables, and on failures inside pipes.
set -Eeuo pipefail   # -E: ERR trap also fires inside functions

# Absolute paths that every script can rely on
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
SERVICE_NAME="transaction-service"
export SCRIPT_DIR SERVICE_DIR SERVICE_NAME

# Exit codes used consistently by all scripts (consumed by the scripts that source this file)
# shellcheck disable=SC2034
readonly EXIT_OK=0 EXIT_ERROR=1 EXIT_USAGE=2 EXIT_MISSING_DEPENDENCY=3 EXIT_HEALTH_CHECK_FAILED=4 EXIT_DEPLOY_FAILED=5

_ts() { date -u +"%Y-%m-%dT%H:%M:%SZ"; }
log_info()  { printf '%s [INFO]  [%s] %s\n' "$(_ts)" "$(basename "$0")" "$*"; }
log_warn()  { printf '%s [WARN]  [%s] %s\n' "$(_ts)" "$(basename "$0")" "$*" >&2; }
log_error() { printf '%s [ERROR] [%s] %s\n' "$(_ts)" "$(basename "$0")" "$*" >&2; }

die() {
    local code="${2:-$EXIT_ERROR}"
    log_error "$1"
    exit "$code"
}

# Print the failing line when any command fails unexpectedly
_on_error() {
    local exit_code=$?
    log_error "Command failed (exit ${exit_code}) at line ${BASH_LINENO[0]}: ${BASH_COMMAND}"
    exit "$exit_code"
}
trap _on_error ERR

require_cmd() {
    local cmd
    for cmd in "$@"; do
        command -v "$cmd" >/dev/null 2>&1 || die "Required command '${cmd}' is not installed or not on PATH" "$EXIT_MISSING_DEPENDENCY"
    done
}

require_env() {
    local var
    for var in "$@"; do
        [[ -n "${!var:-}" ]] || die "Required environment variable '${var}' is not set" "$EXIT_USAGE"
    done
}

# Use the Maven wrapper when present so builds use the pinned Maven version
maven_cmd() {
    # Git Bash / MSYS / Cygwin on Windows: the .cmd wrapper avoids Unix/Windows path mix-ups
    if [[ "$(uname -s)" =~ ^(MINGW|MSYS|CYGWIN) && -f "${SERVICE_DIR}/mvnw.cmd" ]]; then
        echo "${SERVICE_DIR}/mvnw.cmd"
    elif [[ -x "${SERVICE_DIR}/mvnw" ]]; then
        echo "${SERVICE_DIR}/mvnw"
    else
        require_cmd mvn
        echo "mvn"
    fi
}

# Validate a Docker image tag (letters, digits, '.', '_', '-'; max 128 chars)
validate_tag() {
    [[ "$1" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]] || die "Invalid image tag: '$1'" "$EXIT_USAGE"
}

# Validate a Kubernetes namespace name (RFC 1123 label)
validate_namespace() {
    [[ "$1" =~ ^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$ ]] || die "Invalid namespace: '$1'" "$EXIT_USAGE"
}
