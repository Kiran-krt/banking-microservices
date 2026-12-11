#!/usr/bin/env bash
# Build (compile + package) the Transaction Service jar.
#
# Usage: scripts/build.sh [--skip-tests]
#   --skip-tests   package without running tests (CI runs tests in a separate stage)
# Exit codes: 0 ok, 2 bad usage, 3 missing tool, 1 build failure
set -euo pipefail
# shellcheck source=scripts/common.sh source-path=SCRIPTDIR
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

usage() { sed -n '2,6p' "$0"; }

SKIP_TESTS=false
while [[ $# -gt 0 ]]; do
    case "$1" in
        --skip-tests) SKIP_TESTS=true; shift ;;
        -h|--help)    usage; exit "$EXIT_OK" ;;
        *)            usage; die "Unknown argument: $1" "$EXIT_USAGE" ;;
    esac
done

require_cmd java
MVN="$(maven_cmd)"

log_info "Java: $(java -version 2>&1 | head -n 1)"
cd "$SERVICE_DIR"

ARGS=(-B -ntp clean package)
if [[ "$SKIP_TESTS" == "true" ]]; then
    ARGS+=(-DskipTests)
    log_warn "Tests are skipped for this build"
fi

log_info "Running: ${MVN} ${ARGS[*]}"
"$MVN" "${ARGS[@]}"

JAR="${SERVICE_DIR}/target/${SERVICE_NAME}.jar"
[[ -f "$JAR" ]] || die "Build finished but ${JAR} was not produced"
log_info "Build successful: ${JAR} ($(du -h "$JAR" | cut -f1))"
