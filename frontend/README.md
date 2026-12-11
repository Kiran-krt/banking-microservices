# Banking Frontend (React + TypeScript)

Operations console for the Banking Microservices platform. Customer management is fully connected to
the real **Customer Service** API; Accounts and Transactions show clearly-labelled **sample data**
until those services exist.

Stack: React 19 · TypeScript · Vite · Bootstrap 5 · React Router · Axios · React Icons · Recharts ·
Vitest + Testing Library + MSW.

## Run locally

Requirements: Node.js 20.19+ (tested with 24) and a running Customer Service on port 8080.

```bash
# 1. Start Customer Service with CORS for the dev server (see customer-service/README / docs)
#    e.g. CORS_ALLOWED_ORIGINS=http://localhost:5173 in customer-service/.env

# 2. Start the frontend
cd frontend
cp .env.example .env.local     # first time only
npm install                    # first time only
npm run dev                    # http://localhost:5173
```

Sign in with a Customer Service API user (`API_ADMIN_USERNAME` / `API_READER_USERNAME` from the backend
environment). **admin** can create, edit and delete; **reader** can only view.

### Two ways to reach the backend in development

| Option | `.env.local` | How it works |
|--------|--------------|--------------|
| A (default) | `VITE_API_BASE_URL=http://localhost:8080` | Browser calls the backend directly; backend must allow `CORS_ALLOWED_ORIGINS=http://localhost:5173` |
| B | `VITE_API_BASE_URL=` (empty) | Vite dev server proxies `/api` and `/actuator` to `VITE_DEV_PROXY_TARGET` (same origin, no CORS) |

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Development server with hot reload |
| `npm run typecheck` | TypeScript check (app, tests, config) |
| `npm run lint` | ESLint (0 warnings allowed) |
| `npm test` | All unit, component and API integration tests |
| `npm run test:coverage` | Tests + coverage report in `coverage/` |
| `npm run build` | Type check + production build into `dist/` |
| `npm run preview` | Serve the production build locally |

## Docker

```bash
docker build -t banking-frontend:local .
docker run --rm -p 8081:8080 -e BACKEND_URL=http://host.docker.internal:8080 banking-frontend:local
# open http://localhost:8081  (nginx proxies /api to the backend - no CORS needed)
```

## Authentication and security

- The backend uses Spring Security **HTTP Basic** (no login endpoint). Sign-in checks the credentials
  with `GET /api/v1/customers?size=1`.
- Credentials are kept **in memory only** (never localStorage/sessionStorage/cookies). Refresh = sign out.
- Auto sign-out after `VITE_SESSION_TIMEOUT_MINUTES` (default 15) of inactivity; automatic sign-out on 401.
- The backend has no "who am I" endpoint, so the role is discovered when the server returns **403**;
  the UI then switches to read-only mode.
- `X-Requested-With: XMLHttpRequest` stops the browser's native Basic-auth popup.
- nginx adds CSP, X-Frame-Options, nosniff, Referrer-Policy and Permissions-Policy headers.

## Known limitations (backend APIs that do not exist yet)

- **Search / status filter**: the backend has no search endpoint, so filtering loads up to 1,000 customers
  and filters in the browser (the UI says so).
- **Accounts, transactions, balances, monthly transaction chart**: sample data, marked "Sample data".

Full file-by-file guide: [../docs/frontend.md](../docs/frontend.md)

## Account Service

Accounts, Open account and Account details pages use the live Account Service (port 8081 locally).
Set `VITE_ACCOUNT_API_BASE_URL=http://localhost:8081` in `.env.local` (see `.env.example`) and start
Account Service as described in `../docs/account-service.md`. Details: `../docs/frontend.md`.
