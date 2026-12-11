#!/usr/bin/env bash
# Run Transaction Service locally against a PostgreSQL server (e.g. PostgreSQL installed on Windows).
#
# Usage: scripts/run-local.sh [--build] [--env-file <path>]
#   --build            rebuild the jar first (tests skipped; run scripts/test.sh separately)
#   --env-file <path>  settings file to load (default: transaction-service/.env, git-ignored)
#
# The env file must define: DB_HOST DB_PORT DB_NAME DB_USERNAME DB_PASSWORD
#   API_ADMIN_USERNAME API_ADMIN_PASSWORD API_READER_USERNAME API_READER_PASSWORD
#   ACCOUNT_SERVICE_URL ACCOUNT_SERVICE_USERNAME ACCOUNT_SERVICE_PASSWORD (an ADMIN user of Account Service)
# Optional: CORS_ALLOWED_ORIGINS (e.g. http://localhost:5173 for the frontend dev server), APP_LOG_LEVEL
# Java 21 is required: set JAVA_HOME to a JDK 21 if the default java is older.
# Exit codes: 0 ok, 2 bad usage/config, 3 missing tool or database not reachable, 1 other error
set -euo pipefail
# shellcheck source=scripts/common.sh source-path=SCRIPTDIR
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

usage() { sed -n '2,13p' "$0"; }

BUILD=false
ENV_FILE="${SERVICE_DIR}/.env"

while [[ $# -gt 0 ]]; do
    case "$1" in
        --build)    BUILD=true; shift ;;
        --env-file) ENV_FILE="${2:-}"; shift 2 ;;
        -h|--help)  usage; exit "$EXIT_OK" ;;
        *)          usage; die "Unknown argument: $1" "$EXIT_USAGE" ;;
    esac
done

[[ -f "$ENV_FILE" ]] || die "Env file not found: ${ENV_FILE} (copy .env.example to .env and fill it in)" "$EXIT_USAGE"

# Load settings without printing them
set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a
require_env DB_HOST DB_PORT DB_NAME DB_USERNAME DB_PASSWORD \
    API_ADMIN_USERNAME API_ADMIN_PASSWORD API_READER_USERNAME API_READER_PASSWORD \
    ACCOUNT_SERVICE_URL ACCOUNT_SERVICE_USERNAME ACCOUNT_SERVICE_PASSWORD
[[ "$DB_PORT" =~ ^[0-9]{1,5}$ ]] || die "DB_PORT must be a number" "$EXIT_USAGE"

# Pick Java 21+ (JAVA_HOME first, then PATH)
JAVA_BIN="java"
if [[ -n "${JAVA_HOME:-}" ]]; then
    JAVA_BIN="${JAVA_HOME%[\\/]}/bin/java"
fi
command -v "$JAVA_BIN" >/dev/null 2>&1 || [[ -x "$JAVA_BIN" || -x "${JAVA_BIN}.exe" ]] \
    || die "Java not found (JAVA_HOME=${JAVA_HOME:-unset})" "$EXIT_MISSING_DEPENDENCY"
JAVA_MAJOR="$("$JAVA_BIN" -version 2>&1 | head -n 1 | sed -E 's/.*version "([0-9]+).*/\1/')"
[[ "$JAVA_MAJOR" =~ ^[0-9]+$ && "$JAVA_MAJOR" -ge 21 ]] \
    || die "Java 21+ required but found Java ${JAVA_MAJOR:-unknown}. Set JAVA_HOME to a JDK 21." "$EXIT_MISSING_DEPENDENCY"

# Fail fast with a clear message if PostgreSQL is not reachable
if ! (exec 3<>"/dev/tcp/${DB_HOST}/${DB_PORT}") 2>/dev/null; then
    die "PostgreSQL is not reachable at ${DB_HOST}:${DB_PORT}. Is the database service running?" "$EXIT_MISSING_DEPENDENCY"
fi
log_info "PostgreSQL reachable at ${DB_HOST}:${DB_PORT} (database ${DB_NAME}, user ${DB_USERNAME})"

JAR="${SERVICE_DIR}/target/${SERVICE_NAME}.jar"
if [[ "$BUILD" == "true" || ! -f "$JAR" ]]; then
    log_info "Building ${SERVICE_NAME}.jar"
    "${SCRIPT_DIR}/build.sh" --skip-tests
fi

log_info "Starting ${SERVICE_NAME} on port ${SERVER_PORT:-8082} with Java ${JAVA_MAJOR} (Ctrl+C to stop)"
cd "$SERVICE_DIR"
# Relative path: works for native Windows java.exe under Git Bash as well as on Linux
exec "$JAVA_BIN" -jar "target/${SERVICE_NAME}.jar"
