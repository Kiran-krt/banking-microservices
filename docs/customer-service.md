# Customer Service

Manages bank customers: registration, lookup, update and deletion.

## API

Base path: `/api/v1/customers` · Auth: HTTP Basic

| Method | Path | Role | Description | Success |
|--------|------|------|-------------|---------|
| POST | `/api/v1/customers` | ADMIN | Register a customer | 201 + `Location` header |
| GET | `/api/v1/customers/{id}` | READER, ADMIN | Get customer by ID | 200 |
| GET | `/api/v1/customers?page=0&size=20&sort=id,asc` | READER, ADMIN | List customers (paginated) | 200 |
| PUT | `/api/v1/customers/{id}` | ADMIN | Update customer (full update) | 200 |
| DELETE | `/api/v1/customers/{id}` | ADMIN | Delete customer | 204 |
| GET | `/actuator/health`, `/health/liveness`, `/health/readiness` | public | Health checks | 200 |

Request body:

```json
{
  "firstName": "Kiran",
  "lastName": "Thorat",
  "email": "kiran@example.com",
  "phoneNumber": "+919876543210",
  "dateOfBirth": "1995-05-20",
  "address": "Pune, Maharashtra",
  "status": "ACTIVE"
}
```

Validation: names required (max 100), valid email (stored lowercase, unique), phone 10-15 digits with
optional `+`, date of birth in the past, address max 500, `status` optional (`ACTIVE`, `INACTIVE`, `BLOCKED`).

Error format (all errors):

```json
{
  "timestamp": "2026-12-11T10:00:00Z",
  "status": 400,
  "error": "Bad Request",
  "message": "Validation failed",
  "path": "/api/v1/customers",
  "correlationId": "1f0c...",
  "fieldErrors": { "email": "Email must be valid" }
}
```

| Status | When |
|--------|------|
| 400 | Validation failed, malformed JSON, bad ID |
| 401 | Missing / wrong credentials |
| 403 | Role not allowed (e.g. READER trying to delete) |
| 404 | Customer not found |
| 409 | Email already used, or concurrent update |
| 500 | Unexpected error (details only in logs) |

## Configuration (environment variables)

| Variable | Required | Default | Purpose |
|----------|----------|---------|---------|
| `DB_HOST` / `DB_PORT` / `DB_NAME` | no | `localhost` / `5432` / `customerdb` | PostgreSQL location |
| `DB_URL_PARAMS` | no | empty | Extra JDBC params, e.g. `?sslmode=require` |
| `DB_USERNAME` / `DB_PASSWORD` | **yes** | - | Database credentials |
| `API_ADMIN_USERNAME` / `API_ADMIN_PASSWORD` | **yes** | - | Admin API user (password min 12 chars) |
| `API_READER_USERNAME` / `API_READER_PASSWORD` | **yes** | - | Read-only API user (password min 12 chars) |
| `APP_LOG_LEVEL` | no | `INFO` | Log level for `com.banking.customer` |
| `LOGGING_STRUCTURED_FORMAT_CONSOLE` | no | plain text | Set to `ecs` for JSON logs |
| `CORS_ALLOWED_ORIGINS` | no | empty (CORS off) | Comma-separated browser origins allowed to call `/api/**` directly, e.g. `http://localhost:5173` |

## File guide

### Application code (`src/main/java/com/banking/customer`)

| File | Purpose |
|------|---------|
| `CustomerServiceApplication` | Spring Boot entry point |
| `controller/CustomerController` | REST endpoints (HTTP in/out only, no business logic) |
| `service/CustomerService`, `CustomerServiceImpl` | Business rules: email uniqueness, normalisation, transactions |
| `repository/CustomerRepository` | Spring Data JPA database access |
| `entity/Customer`, `CustomerStatus` | Database table mapping; `@Version` prevents lost updates |
| `dto/CustomerRequest` | Incoming JSON + validation rules |
| `dto/CustomerResponse`, `PageResponse`, `ErrorResponse` | Outgoing JSON shapes (entity never exposed directly) |
| `exception/GlobalExceptionHandler` | Turns every exception into a clean JSON error; hides internals |
| `exception/CustomerNotFoundException`, `DuplicateEmailException` | Business errors (404 / 409) |
| `config/SecurityConfig` | Who can call what; stateless HTTP Basic |
| `config/ApiSecurityProperties` | Reads API users from env vars; refuses to start if missing/weak |
| `config/CorsProperties` | Allowed browser origins for CORS (frontend dev server); empty = disabled |
| `config/CorrelationIdFilter` | Request tracing ID in every log line + access log |
| `resources/application.yml` | All settings, driven by environment variables |
| `resources/db/migration/V1__create_customers_table.sql` | Flyway schema migration |

### Tests (`src/test`)

| File | Type | What it checks |
|------|------|----------------|
| `service/CustomerServiceImplTest` | Unit (Mockito) | Business rules, not-found and duplicate cases |
| `controller/CustomerControllerTest` | Unit (web layer) | Status codes, validation, security roles, error body, correlation ID |
| `config/ApiSecurityPropertiesTest` | Unit | App refuses to start with missing / weak API passwords; passwords never printed |
| `CustomerApiIT` | Integration (H2) | Full app: CRUD lifecycle, pagination, duplicates, health endpoints, auth |
| `CustomerPostgresIT` | Integration (real PostgreSQL) | Flyway + JPA on PostgreSQL 16 via Testcontainers; skipped when Docker is missing |
| `resources/application-test.yml` | Config | H2 database + test-only users |

### Build, container and pipeline

| File | Purpose |
|------|---------|
| `pom.xml` | Dependencies; surefire (unit), failsafe (`*IT`), JaCoCo 80% coverage gate |
| `mvnw`, `mvnw.cmd`, `.mvn/` | Maven wrapper - pins Maven 3.9.16 |
| `Dockerfile` | Multi-stage build, JRE-only Alpine runtime, non-root user 10001, layered jar |
| `.dockerignore` | Keeps secrets and junk out of the image build |
| `docker-compose.yml` | Local PostgreSQL + service, hardened (read-only FS, no caps, localhost ports) |
| `.env.example` | Template for local secrets (copy to `.env`, never commit `.env`) |
| `Jenkinsfile` | CI/CD: checkout → build → unit tests → quality → package → docker → Trivy scan → ECR → EKS → health check → rollback on failure |

### Kubernetes (`k8s/`)

| File | Purpose |
|------|---------|
| `namespace.yaml` | `banking` namespace with Pod Security "restricted" |
| `serviceaccount.yaml` | Pod identity, API token not mounted, optional IRSA |
| `configmap.yaml` | Non-secret settings (DB host, TLS mode, log format) |
| `secret.yaml` | **Template only** (placeholders) - real secret comes from Jenkins / Secrets Manager |
| `deployment.yaml` | 2+ replicas, zero-downtime rolling update, probes, limits, non-root, read-only FS, AZ spread |
| `service.yaml` | Internal ClusterIP service (port 80 → 8080) |
| `hpa.yaml` | Autoscale 2-6 pods on CPU 70% / memory 80% |
| `ingress.yaml` | Internal AWS ALB with HTTPS (ACM cert), TLS 1.2/1.3 |
| `networkpolicy.yaml` | Only allowed traffic: in from namespace/VPC on 8080; out to DNS and PostgreSQL |

### Scripts (`scripts/`)

All use `set -euo pipefail`, timestamped logs, input validation and fixed exit codes
(0 ok, 1 error, 2 bad usage, 3 missing tool, 4 unhealthy, 5 deploy failed).

| Script | Purpose |
|--------|---------|
| `common.sh` | Shared logging, error trap, checks (sourced by the others) |
| `build.sh [--skip-tests]` | Build the jar |
| `test.sh [unit\|all]` | Unit tests, or unit + integration + coverage |
| `docker-build.sh <tag>` | Build the Docker image |
| `docker-push.sh <tag>` | Push to an existing ECR repo; writes digest URI to `target/image-uri.txt` |
| `deploy.sh --image <uri>` | Apply manifests, create secret from env, wait for rollout (`--dry-run`, `--with-ingress`, `--auto-rollback`) |
| `rollback.sh [--to-revision N]` | `kubectl rollout undo` and wait until healthy |
| `health-check.sh --url <u>` / `--k8s` | Poll `/actuator/health/readiness` with retries |
| `cleanup.sh [--build] [--docker] [--compose] [--k8s --yes]` | Remove build output, images, local stack, or cluster resources |
| `run-local.sh [--build]` | Run the jar locally against PostgreSQL using settings from `.env` |

## Run locally with PostgreSQL installed on Windows

PostgreSQL 16 runs as the Windows service `postgresql-x64-16` (auto-start, listens on localhost:5432 only).

| Item | Value |
|------|-------|
| Database | `customerdb` (UTF-8), owned by `customer_app` |
| App user | `customer_app` - not a superuser, cannot create databases/roles, max 30 connections |
| Schema | created by Flyway on first start (`flyway_schema_history` table) |
| App settings | `customer-service/.env` (git-ignored): `DB_*`, `API_*`, `CORS_ALLOWED_ORIGINS` |
| Superuser password | `.env.local-postgres` in the repo root (git-ignored) - for admin tasks only |

Start the backend (Git Bash, JDK 21):

```bash
cd customer-service
JAVA_HOME='C:\Users\HP\.jdks\ms-21.0.9' scripts/run-local.sh          # add --build after code changes
```

`run-local.sh` loads `.env`, checks Java 21 and that PostgreSQL is reachable, then runs the jar.

Useful commands:

```bash
PSQL="/c/Program Files/PostgreSQL/16/bin/psql.exe"
set -a; . customer-service/.env; set +a
PGPASSWORD="$DB_PASSWORD" "$PSQL" -h localhost -U "$DB_USERNAME" -d "$DB_NAME"   # open a SQL shell
sc query postgresql-x64-16                                                       # service status
```

To create the same setup on another machine: install PostgreSQL 16, then as the `postgres` superuser run
`CREATE ROLE customer_app LOGIN PASSWORD '<strong password>';` and
`CREATE DATABASE customerdb OWNER customer_app;`, and put the values in `customer-service/.env`.

## Jenkins setup

Create these credentials: `aws-jenkins-ci` (AWS credentials), `aws-account-id` (secret text),
`customer-db`, `customer-api-admin`, `customer-api-reader` (username/password).
Agent label `linux-docker` needs JDK 21, Docker, AWS CLI v2, kubectl and Trivy.
Plugins: Pipeline, Git, Credentials Binding, AWS Credentials, JUnit, Timestamper, (optional) SonarQube Scanner.

## Security notes

- No real credentials anywhere in Git; app fails fast if credentials are missing or shorter than 12 chars.
- Logs contain customer IDs only - no email, phone or date of birth.
- Error responses never include stack traces or SQL errors.
- Containers run as non-root with a read-only filesystem and no Linux capabilities.
- HTTP Basic keeps this first service simple; move to OAuth2/JWT (Cognito or Keycloak) before real production use.
- EKS `preStop.sleep` needs Kubernetes 1.30+.
