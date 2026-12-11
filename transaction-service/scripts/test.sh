#!/usr/bin/env bash
# Run Transaction Service tests.
#
# Usage: scripts/test.sh [unit|all]
#   unit  unit tests only (mvn test)                                  - default
#   all   unit + integration tests + coverage gate (mvn verify)
# Reports: target/surefire-reports, target/failsafe-reports, target/site/jacoco
# Exit codes: 0 ok, 2 bad usage, 3 missing tool, 1 test failure
set -euo pipefail
# shellcheck source=scripts/common.sh source-path=SCRIPTDIR
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

MODE="${1:-unit}"
case "$MODE" in
    unit) GOAL="test" ;;
    all)  GOAL="verify" ;;
    -h|--help) sed -n '2,8p' "$0"; exit "$EXIT_OK" ;;
    *)    die "Invalid mode '${MODE}'. Use 'unit' or 'all'." "$EXIT_USAGE" ;;
esac

require_cmd java
MVN="$(maven_cmd)"
cd "$SERVICE_DIR"

log_info "Running ${MODE} tests: ${MVN} -B -ntp ${GOAL}"
if "$MVN" -B -ntp "$GOAL"; then
    log_info "Tests passed (mode: ${MODE})"
else
    die "Tests failed - see target/surefire-reports and target/failsafe-reports"
fi
