# Banking Microservices

A banking platform built as independent Spring Boot microservices, deployed to **AWS EKS**
with **Jenkins** CI/CD, **Docker** images in **Amazon ECR**, and **Terraform** for infrastructure.

| Service | Status |
|---------|--------|
| [customer-service](customer-service/) | Done - implemented and tested |
| [frontend](frontend/) | Done - React UI, customer management connected to Customer Service |
| [account-service](account-service/) | Done - accounts, deposits/withdrawals, ledger; calls Customer Service |
| [transaction-service](transaction-service/) | Done - transfers (saga with refund), deposits/withdrawals, idempotency, monthly summary; calls Account Service |

## Tech stack

Java 21 · Spring Boot 3.5 · Maven · Spring Data JPA · Flyway · Spring Security · PostgreSQL 16 ·
Docker · Kubernetes · AWS EKS / ECR · Jenkins · Bash · Terraform · Git / GitHub

## Repository layout

```
banking-microservices/
├── customer-service/    Customer Service (code, Dockerfile, Jenkinsfile, k8s/, scripts/)
├── account-service/     Account Service (same layout as customer-service)
├── transaction-service/ Transaction Service (same layout)
├── frontend/            React + TypeScript UI (Dockerfile, nginx.conf, Jenkinsfile, k8s/)
├── terraform/           AWS infrastructure as code (pending approval)
├── docs/                Documentation
└── README.md
```

## Customer Service - quick start

Prerequisites: JDK 21 (Maven is included as the `mvnw` wrapper).

```bash
cd customer-service
./mvnw verify                 # unit + integration tests + coverage gate
```

Run locally with PostgreSQL installed on Windows (settings in git-ignored `customer-service/.env`):

```bash
JAVA_HOME='C:\Users\HP\.jdks\ms-21.0.9' scripts/run-local.sh     # http://localhost:8080
```

Or run locally with Docker:

```bash
cp .env.example .env          # set strong passwords; .env is git-ignored
docker compose up --build
scripts/health-check.sh --url http://localhost:8080
```

Call the API (HTTP Basic, users from `.env`):

```bash
curl -u admin:<password> -H 'Content-Type: application/json' \
  -d '{"firstName":"Kiran","lastName":"Thorat","email":"kiran@example.com","phoneNumber":"+919876543210","dateOfBirth":"1995-05-20"}' \
  http://localhost:8080/api/v1/customers
```

Full details: [docs/customer-service.md](docs/customer-service.md)

## Account Service - quick start

Needs Customer Service running on port 8080. Settings in git-ignored `account-service/.env`.

```bash
cd account-service
JAVA_HOME='C:\Users\HP\.jdks\ms-21.0.9' scripts/run-local.sh     # http://localhost:8081
```

Details: [docs/account-service.md](docs/account-service.md)

## Transaction Service - quick start

Needs Customer Service (8080) and Account Service (8081) running. Settings in git-ignored `transaction-service/.env`.

```bash
cd transaction-service
JAVA_HOME='C:\Users\HP\.jdks\ms-21.0.9' scripts/run-local.sh     # http://localhost:8082
```

Details: [docs/transaction-service.md](docs/transaction-service.md)

## Frontend - quick start

```bash
cd frontend
cp .env.example .env.local    # first time only
npm install                   # first time only
npm run dev                   # http://localhost:5173 (backend must allow CORS_ALLOWED_ORIGINS=http://localhost:5173)
```

Details: [frontend/README.md](frontend/README.md) and [docs/frontend.md](docs/frontend.md)
