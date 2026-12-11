# Transaction Service

Records every money movement (deposit, withdrawal, **transfer**) and runs it against Account Service,
which stays the only owner of balances. Local port: **8082** · Database: `transactiondb` · Package `com.banking.transaction`.

## API

Base path `/api/v1/transactions` · HTTP Basic (same users as the other services)

| Method | Path | Role | Description | Success |
|--------|------|------|-------------|---------|
| POST | `/transfers` | ADMIN | Transfer between two accounts | 201 (200 on replay) |
| POST | `/deposits` | ADMIN | Deposit into one account | 201 (200 on replay) |
| POST | `/withdrawals` | ADMIN | Withdraw from one account | 201 (200 on replay) |
| GET | `/{id}` | READER, ADMIN | One transaction | 200 |
| GET | `?accountId=&customerId=&type=&status=&page=&size=&sort=` | READER, ADMIN | List / filter (max 100 per page) | 200 |
| GET | `/summary?months=6` | READER, ADMIN | Completed transactions per month (1-24 months) | 200 |
| GET | `/actuator/health` (+ liveness/readiness) | public | Health | 200 |

Optional header on POST: **`Idempotency-Key`** (8-64 chars, letters/digits/`-`). Same key + same request
returns the stored transaction (HTTP 200) without moving money again; same key + different request returns
422 `IDEMPOTENCY_KEY_REUSED`. A unique DB constraint makes this safe even for parallel duplicates.

```json
// POST /api/v1/transactions/transfers
{ "sourceAccountId": 5, "targetAccountId": 4, "amount": 1000.25, "description": "Rent December" }

// POST /api/v1/transactions/deposits   (or /withdrawals)
{ "accountId": 4, "amount": 500.00, "description": "Cash at branch" }
```

Response (`TransactionResponse`, null fields omitted): `id, reference, type, status, sourceAccountId,
sourceAccountNumber, sourceCustomerId, targetAccountId, targetAccountNumber, targetCustomerId, amount, currency,
description, failureCode, failureReason, initiatedBy, createdAt, updatedAt, completedAt`.

Errors use the shared shape plus `code` and, when a recorded transaction did not complete, `transactionId`.

## How a transfer works (saga)

There is no distributed database transaction. A transfer is a sequence of Account Service calls:

| Step | Call | If refused | If outcome unknown (timeout / 5xx) |
|------|------|-----------|------------------------------------|
| 1 Debit source | `POST /accounts/{src}/withdraw` | `FAILED` - nothing changed, 422 with Account Service's code (e.g. `INSUFFICIENT_FUNDS`) | search the source ledger for the step tag; found -> continue, else `NEEDS_REVIEW` |
| 2 Credit target | `POST /accounts/{dst}/deposit` | go to step R | search the target ledger; found -> `COMPLETED`, else `NEEDS_REVIEW` (no blind refund) |
| R Refund source | `POST /accounts/{src}/deposit` | `NEEDS_REVIEW` (logged as ERROR) | same ledger check |

- Each ledger entry in Account Service starts with **`[TXN <reference> D|C|R]`**, so every balance change can be
  traced to its transaction and an uncertain call can be checked afterwards.
- Successful refund -> status `REVERSED`, HTTP 422 `TRANSFER_REVERSED` ("... The amount was returned to account X").
- `NEEDS_REVIEW` -> HTTP 503 `TRANSACTION_NEEDS_REVIEW` with the reference; an operator must check both accounts.
- Connection refused / connect timeout = definitely not applied -> `FAILED`, 503 `DEPENDENCY_UNAVAILABLE`.
- No DB connection is held while Account Service is called (each record save is its own short transaction).

| Status | Meaning |
|--------|---------|
| `PENDING` | in progress |
| `COMPLETED` | all steps done |
| `FAILED` | refused at the first step; no money moved |
| `REVERSED` | debited, credit refused, refunded |
| `NEEDS_REVIEW` | outcome could not be confirmed - manual check |

## Configuration

| Variable | Required | Default | Purpose |
|----------|----------|---------|---------|
| `DB_HOST` / `DB_PORT` / `DB_NAME` | no | `localhost` / `5432` / `transactiondb` | PostgreSQL |
| `DB_USERNAME` / `DB_PASSWORD` | **yes** | - | Database credentials |
| `API_ADMIN_*` / `API_READER_*` | **yes** | - | API users (min 12-char passwords) |
| `ACCOUNT_SERVICE_URL` | no | `http://localhost:8081` | Account Service base URL |
| `ACCOUNT_SERVICE_USERNAME` / `_PASSWORD` | **yes** | - | An **ADMIN** user of Account Service (moves money) |
| `ACCOUNT_SERVICE_CONNECT_TIMEOUT` / `_READ_TIMEOUT` | no | `2s` / `10s` | Remote call timeouts |
| `TRANSACTION_REPORT_ZONE` | no | `Asia/Kolkata` | Time zone for the monthly summary |
| `TRANSACTION_RECONCILE_LOOKBACK` | no | `50` | Ledger entries searched after an uncertain call |
| `SERVER_PORT` | no | `8082` (8080 in containers) | HTTP port |
| `CORS_ALLOWED_ORIGINS` | no | empty | Browser origins (e.g. `http://localhost:5173`) |

## Run locally

Database `transactiondb` owned by `transaction_app` (no access to `customerdb` / `accountdb`).
Settings in git-ignored `transaction-service/.env`. Customer Service (8080) and Account Service (8081) must be running.

```bash
cd transaction-service
JAVA_HOME='C:\Users\HP\.jdks\ms-21.0.9' scripts/run-local.sh      # http://localhost:8082
```

## File guide

| Path | Purpose |
|------|---------|
| `controller/TransactionController` | REST endpoints, Idempotency-Key header, 201 vs 200 on replay |
| `service/TransactionServiceImpl` | Saga (debit/credit/refund), ledger reconciliation, idempotency, monthly summary |
| `client/AccountClient` (+ `AccountSummary`, `LedgerEntrySummary`, ...) | Account Service calls and error mapping (definite failure vs unknown outcome) |
| `entity/Transaction`, `TransactionType`, `TransactionStatus` | Record and its allowed state changes |
| `repository/TransactionRepository`, `TransactionSpecifications` | JPA + optional list filters |
| `dto/*` | Requests (`TransferRequest`, `CashRequest`), `TransactionResponse`, `MonthlySummary`, `ErrorResponse` |
| `exception/*` | Business (422), not found (404), failed transaction (422/503 + id), downstream (503), global handler |
| `config/*` | Security (roles, CORS incl. `Idempotency-Key`), Account Service client, properties, correlation ID |
| `db/migration/V1__create_transactions.sql` | Table, unique reference + idempotency key, CHECK constraints, indexes |
| Tests: `TransactionServiceImplTest` (21), `AccountClientTest` (13), `TransactionControllerTest` (14), `TransactionTest` (4), `ApiSecurityPropertiesTest` (3), `TransactionApiIT` (5, incl. 8 parallel duplicate requests), `TransactionPostgresIT` (Testcontainers, skipped without Docker) | |
| `Dockerfile`, `.dockerignore`, `docker-compose.yml` (DB on host 5434), `.env.example` | Containers / local stack |
| `k8s/*` | Same production settings as the other services; NetworkPolicy allows egress to Account Service pods only |
| `scripts/*` | Same scripts (`SERVICE_NAME=transaction-service`); deploy.sh adds the Account Service client secret |
| `Jenkinsfile` | Same 11 stages; credentials `transaction-db`, `transaction-api-admin`, `transaction-api-reader`, `transaction-account-client` |

## Known limits / next steps

- Transaction Service uses Account Service's general ADMIN user; a dedicated least-privilege service role is recommended.
- `NEEDS_REVIEW` items have no operator UI or automatic retry job yet (they are listed with `?status=NEEDS_REVIEW`).
- Direct deposits/withdrawals through Account Service's own API are not recorded here (the frontend always uses Transaction Service).
- Monthly summary groups in memory (fine for this scale; use a SQL `GROUP BY` / reporting table for large volumes).
