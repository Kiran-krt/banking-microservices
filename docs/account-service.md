# Account Service

Opens and manages bank accounts, holds balances, and records every balance change in an
append-only ledger. Depends on **Customer Service** to check that the account owner exists and is ACTIVE.

## API

Base path: `/api/v1/accounts` · Auth: HTTP Basic (same users as Customer Service) · Local port: **8081**

| Method | Path | Role | Description | Success |
|--------|------|------|-------------|---------|
| POST | `/api/v1/accounts` | ADMIN | Open an account | 201 + `Location` |
| GET | `/api/v1/accounts/{id}` | READER, ADMIN | Get one account | 200 |
| GET | `/api/v1/accounts?customerId=&status=&page=&size=&sort=` | READER, ADMIN | List / filter accounts | 200 |
| PATCH | `/api/v1/accounts/{id}/status` | ADMIN | Freeze, unfreeze or close | 200 |
| POST | `/api/v1/accounts/{id}/deposit` | ADMIN | Add money | 201 (ledger entry) |
| POST | `/api/v1/accounts/{id}/withdraw` | ADMIN | Take money out | 201 (ledger entry) |
| GET | `/api/v1/accounts/{id}/entries` | READER, ADMIN | Balance history, newest first | 200 |
| GET | `/actuator/health`, `/health/liveness`, `/health/readiness` | public | Health checks | 200 |

There is **no DELETE**: bank accounts are closed, never deleted (records must be kept).

### Requests

```json
// POST /api/v1/accounts
{ "customerId": 2, "accountType": "SAVINGS", "initialDeposit": 5000.00 }

// POST /api/v1/accounts/{id}/deposit   (or /withdraw)
{ "amount": 1250.75, "description": "Salary December" }

// PATCH /api/v1/accounts/{id}/status
{ "status": "FROZEN", "reason": "KYC review" }
```

### Responses

```json
// AccountResponse
{ "id": 1, "accountNumber": "100000000001", "customerId": 2, "accountType": "SAVINGS",
  "currency": "INR", "balance": 6250.75, "status": "ACTIVE",
  "createdAt": "...", "updatedAt": "...", "closedAt": null }

// LedgerEntryResponse
{ "id": 2, "reference": "uuid", "accountId": 1, "entryType": "CREDIT", "amount": 1250.75,
  "balanceAfter": 6250.75, "description": "Salary December", "createdAt": "..." }
```

## Business rules

| Rule | Error |
|------|-------|
| Customer must exist in Customer Service | 422 `CUSTOMER_NOT_ELIGIBLE` |
| Customer must be ACTIVE (not INACTIVE / BLOCKED) | 422 `CUSTOMER_NOT_ELIGIBLE` |
| Fixed deposit needs initial deposit >= `ACCOUNT_FD_MINIMUM` (1000.00) | 422 `FD_MINIMUM_NOT_MET` |
| No withdrawals from a fixed deposit | 422 `WITHDRAWAL_NOT_ALLOWED` |
| Amount > 0, at most 2 decimals | 400 `fieldErrors.amount` |
| Single amount <= `ACCOUNT_MAX_TRANSACTION_AMOUNT` (1,000,000.00) | 422 `LIMIT_EXCEEDED` |
| Withdrawal cannot exceed balance (balance never negative; also a DB CHECK) | 422 `INSUFFICIENT_FUNDS` |
| Deposit / withdraw only on ACTIVE accounts | 422 `ACCOUNT_NOT_ACTIVE` |
| Status: ACTIVE <-> FROZEN, ACTIVE/FROZEN -> CLOSED; CLOSED is final | 422 `INVALID_STATUS_CHANGE` |
| Close only with zero balance | 422 `BALANCE_NOT_ZERO` |
| Customer Service down / timeout | 503 `DEPENDENCY_UNAVAILABLE` |
| Two updates collide | 409 `CONCURRENT_UPDATE` |

Errors use the same JSON shape as Customer Service, plus a machine-readable `code`.

### Money safety

- Balances are `NUMERIC(19,2)` / `BigDecimal` - never floating point.
- Every deposit/withdrawal locks the account row (`SELECT ... FOR UPDATE`, 5 s timeout) and writes the
  balance and the ledger entry in **one transaction**. Verified: 30 parallel withdrawals against real
  PostgreSQL -> exactly the affordable number succeed, balance ends at exactly 0.00, ledger matches.
- Ledger entries are immutable (`@Immutable`, no update/delete API) and store the request's correlation ID.
- The Customer Service call happens **before** the database transaction, so a slow remote call never
  holds a DB connection or lock.
- Account numbers: 12 digits from a database sequence (`100000000001`, ...), unique constraint.

## Configuration (environment variables)

| Variable | Required | Default | Purpose |
|----------|----------|---------|---------|
| `DB_HOST` / `DB_PORT` / `DB_NAME` | no | `localhost` / `5432` / `accountdb` | PostgreSQL location |
| `DB_USERNAME` / `DB_PASSWORD` | **yes** | - | Database credentials |
| `API_ADMIN_*` / `API_READER_*` | **yes** | - | API users (min 12-char passwords) |
| `CUSTOMER_SERVICE_URL` | no | `http://localhost:8080` | Customer Service base URL |
| `CUSTOMER_SERVICE_USERNAME` / `_PASSWORD` | **yes** | - | A READER user of Customer Service |
| `CUSTOMER_SERVICE_CONNECT_TIMEOUT` / `_READ_TIMEOUT` | no | `2s` / `5s` | Remote call timeouts |
| `ACCOUNT_MAX_TRANSACTION_AMOUNT` | no | `1000000.00` | Single-transaction limit |
| `ACCOUNT_FD_MINIMUM` | no | `1000.00` | Minimum fixed-deposit opening amount |
| `SERVER_PORT` | no | `8081` (8080 in containers) | HTTP port |
| `CORS_ALLOWED_ORIGINS` | no | empty | Browser origins (e.g. `http://localhost:5173`) |

## Run locally (PostgreSQL on Windows)

Database `accountdb` owned by `account_app` (cannot access `customerdb` - database per service).
Settings are in git-ignored `account-service/.env`. Customer Service must be running on port 8080.

```bash
cd account-service
JAVA_HOME='C:\Users\HP\.jdks\ms-21.0.9' scripts/run-local.sh      # http://localhost:8081
```

## File guide

| Path | Purpose |
|------|---------|
| `controller/AccountController` | REST endpoints |
| `service/AccountService(Impl)` | Business rules, locking, ledger writes |
| `client/CustomerClient` | Calls Customer Service; maps 404 -> not eligible, 5xx/timeout -> 503 |
| `repository/AccountRepository` | JPA + `findByIdForUpdate` row lock + account-number sequence |
| `repository/LedgerEntryRepository` | Ledger queries |
| `entity/Account`, `LedgerEntry`, `AccountType`, `AccountStatus`, `EntryType` | Data model and status rules |
| `dto/*` | Request/response records, `CustomerSummary` (fields read from Customer Service) |
| `exception/*` | Not found, business rule (422), downstream (503), global JSON error handler |
| `config/SecurityConfig`, `ApiSecurityProperties`, `CorsProperties`, `CorrelationIdFilter` | Same security model as Customer Service |
| `config/CustomerServiceProperties`, `RestClientConfig` | Remote client: URL, credentials, timeouts, correlation-ID propagation |
| `config/AccountLimitsProperties` | Currency, transaction limit, FD minimum |
| `db/migration/V1__create_accounts_and_ledger.sql` | Tables, sequence, CHECK constraints, indexes |
| Tests: `AccountServiceImplTest` (18), `AccountControllerTest` (22), `CustomerClientTest` (6), `AccountStatusTest` (7), `ApiSecurityPropertiesTest` (3), `AccountApiIT` (6, incl. 20-thread overdraft test), `AccountPostgresIT` (Testcontainers, skipped without Docker) | |
| `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `.env.example` | Container build and local stack (DB on host port 5433) |
| `k8s/*` | Same production settings as Customer Service; NetworkPolicy also allows egress to Customer Service pods |
| `scripts/*` | Same scripts as Customer Service (`SERVICE_NAME=account-service`); deploy.sh adds the Customer Service client secret |
| `Jenkinsfile` | Same 11 stages; credentials `account-db`, `account-api-admin`, `account-api-reader`, `account-customer-client` |

## Not yet done

- Frontend Accounts page still shows sample data (to be connected next, with an nginx route for `/api/v1/accounts`).
- Transfers between accounts belong to the future Transaction Service (it will call deposit/withdraw).
- Idempotency keys for deposit/withdraw (safe client retries) are recommended before production.
