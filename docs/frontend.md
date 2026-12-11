# Frontend - file guide

## Backend contract used (from customer-service source code)

| Frontend call | Backend | Role |
|---------------|---------|------|
| `customerService.list({page,size,sort})` | `GET /api/v1/customers?page&size&sort` → `PageResponse<CustomerResponse>` | READER, ADMIN |
| `customerService.getById(id)` | `GET /api/v1/customers/{id}` | READER, ADMIN |
| `customerService.create(req)` | `POST /api/v1/customers` → 201 | ADMIN |
| `customerService.update(id, req)` | `PUT /api/v1/customers/{id}` (full update) | ADMIN |
| `customerService.remove(id)` | `DELETE /api/v1/customers/{id}` → 204 | ADMIN |
| `customerService.verifyCredentials()` | `GET /api/v1/customers?page=0&size=1` (login check) | any |
| `customerService.health()` | `GET /actuator/health` | public |

Field names and validation rules come from `CustomerRequest.java`, `CustomerResponse.java`,
`PageResponse.java`, `ErrorResponse.java` and `CustomerStatus.java`.

## Live vs sample data

| Screen / widget | Source |
|-----------------|--------|
| Total customers, recent customers, customer growth chart | **Live** (Customer Service) |
| Customers list / add / edit / details / delete | **Live** |
| Total accounts, total transactions, total balance, monthly transactions chart, recent transactions | **Sample** (`src/data/sampleData.ts`) |
| Accounts page, Transactions page | **Sample** (warning banner on page) |

## Files

### Configuration
| File | Purpose |
|------|---------|
| `package.json` / `package-lock.json` | Dependencies and npm scripts |
| `vite.config.ts` | Dev server (port 5173, `/api` proxy), build, Vitest config |
| `tsconfig*.json` | Strict TypeScript for app, tests and Vite config |
| `eslint.config.js` | ESLint with TypeScript and React Hooks (React Compiler) rules |
| `index.html` | HTML entry; loads `/config.js` before the app |
| `public/config.js` | Runtime config (replaced by the K8s ConfigMap) |
| `.env.example` | Build-time variables for local development |

### Source (`src/`)
| Path | Purpose |
|------|---------|
| `main.tsx`, `App.tsx` | Bootstraps React, Bootstrap CSS, router and providers |
| `config.ts` | Resolves API URL / environment / session timeout |
| `routes/AppRoutes.tsx` | All routes (pages lazy-loaded) |
| `routes/ProtectedRoute.tsx` | Redirects to `/login` when signed out |
| `services/api.ts` | Axios client: Basic auth header (memory only), correlation ID, error normalisation (`ApiError`) |
| `services/customerService.ts` | Typed calls for every Customer Service endpoint |
| `context/AuthContext.tsx` | Sign in/out, idle timeout, read-only detection |
| `context/ToastContext.tsx` | Success / error notifications |
| `hooks/useAsyncData.ts` | Generic loader with derived loading state and stale-response protection |
| `hooks/useCustomers.ts`, `useCustomer.ts` | Customer list (server paging, browser search/filter) and single customer |
| `hooks/useDebounce.ts`, `useDocumentTitle.ts` | Search debounce, page titles |
| `types/customer.ts`, `types/api.ts` | TypeScript mirrors of the Java DTOs |
| `utils/validation.ts` | Form rules identical to `CustomerRequest.java` |
| `utils/format.ts`, `pagination.ts`, `growth.ts` | Formatting, page window, growth chart series |
| `data/sampleData.ts` | Sample accounts/transactions (clearly marked) |
| `components/layout/*` | Sidebar, top bar (user menu, sign-out confirm), page shell |
| `components/common/*` | Spinner, error alert, empty state, confirm dialog, pagination, badges, page header |
| `components/customers/CustomerForm.tsx` | Add/edit form with inline validation and server field errors |
| `components/dashboard/*` | Stat cards, charts, recent lists |
| `pages/*` | Login, Dashboard, Customers, AddCustomer, EditCustomer, CustomerDetails, Accounts, Transactions, Settings, NotFound |
| `styles/global.css` | White + navy theme on top of Bootstrap |
| `assets/logo.svg` | Brand logo |

### Tests
| File | Type |
|------|------|
| `utils/validation.test.ts` | Form validation rules (mirror of backend) |
| `utils/utils.test.ts` | Pagination window, growth series, formatting |
| `components/customers/CustomerForm.test.tsx` | Form validation and submit behaviour |
| `components/common/common.test.tsx` | Confirm dialog, pagination, badges, error alert |
| `services/customerService.test.ts` | API integration: headers, CRUD, 400/401/403/404/409/5xx/network mapping |
| `pages/pages.test.tsx` | Full-app flows: login, route protection, dashboard, list/search/filter/paging, add, edit, delete, read-only, navigation |
| `test/server.ts` | MSW mock that reproduces the real backend contract (paths, roles, errors) |

### Delivery
| File | Purpose |
|------|---------|
| `Dockerfile` | Node 24 build → unprivileged nginx (UID 101, port 8080), health check |
| `nginx.conf` | SPA routing, `/api` + `/actuator/health` proxy, caching, security headers, `/healthz` |
| `.dockerignore` | Keeps `node_modules`, secrets and CI files out of the build context |
| `k8s/configmap.yaml` | `BACKEND_URL` and runtime `config.js` |
| `k8s/deployment.yaml` | 2 replicas, zero-downtime rollout, probes, limits, non-root, read-only FS |
| `k8s/service.yaml` | ClusterIP 80 → 8080 |
| `k8s/ingress.yaml` | Internal HTTPS ALB, shares the `banking` ALB group |
| `Jenkinsfile` | Separate frontend pipeline (backend pipeline untouched) |

## Backend change made for the frontend

Only CORS was added to Customer Service (no other backend code changed):
`config/CorsProperties.java`, a `CorsConfigurationSource` bean + `.cors()` in `SecurityConfig.java`,
`app.cors.allowed-origins: ${CORS_ALLOWED_ORIGINS:}` in `application.yml` (empty = disabled),
and 3 new tests in `CustomerControllerTest`. In Kubernetes CORS stays disabled because nginx serves the
UI and proxies `/api` on the same origin.


## Account Service integration

Live pages backed by Account Service (`/api/v1/accounts`, see [account-service.md](account-service.md)):

| Route | Page | Purpose |
|-------|------|---------|
| `/accounts` | `pages/Accounts.tsx` | Server-side paged list; filter by customer and status; sort by date or balance |
| `/accounts/new` (`?customerId=`) | `pages/OpenAccount.tsx` | Open Savings / Current / Fixed deposit; only ACTIVE customers selectable |
| `/accounts/:id` | `pages/AccountDetails.tsx` | Balance, owner, deposit / withdraw dialogs, freeze / unfreeze / close, paged history |
| `/customers/:id` | `components/accounts/CustomerAccounts.tsx` | Customer's accounts + "Open account"; delete is refused in the UI while open accounts exist |
| `/` | `pages/Dashboard.tsx` | Total Accounts and Total Balance are now **live** (open accounts); transactions stay sample data |
| `/settings` | `pages/Settings.tsx` | Health check for both services |

| File | Purpose |
|------|---------|
| `types/account.ts` | Mirrors the Java DTOs/enums, limits and the allowed status changes |
| `services/accountService.ts` | Every Account Service endpoint (no DELETE - accounts are closed) |
| `services/api.ts` | Shared client factory: `apiClient` (customer) and `accountApiClient` (account); maps 422 / 503 and keeps the `code` |
| `utils/money.ts` | Amount parsing/validation: > 0, max 2 decimals, <= 1,000,000, fixed-deposit minimum 1,000 |
| `components/accounts/MoneyDialog.tsx`, `StatusDialog.tsx` | Deposit/withdraw form and status-change confirmation |
| `test/accountMock.ts` | MSW mock of the real Account Service contract (rules, codes, roles) |

The browser checks are for user experience only; Account Service enforces every rule again.

### Configuration

| Setting | Dev (direct) | Containers / Kubernetes |
|---------|--------------|------------------------|
| Account Service URL | `VITE_ACCOUNT_API_BASE_URL=http://localhost:8081` | empty -> nginx proxies `/api/v1/accounts` to `ACCOUNT_BACKEND_URL` |
| Account health | `http://localhost:8081/actuator/health` | `/account-service/actuator/health` -> `${ACCOUNT_BACKEND_URL}/actuator/health` |
| Vite proxy (when the URL is empty) | `VITE_DEV_ACCOUNT_PROXY_TARGET` (default `http://localhost:8081`) | - |

Account Service must allow the frontend origin: `CORS_ALLOWED_ORIGINS=http://localhost:5173` (already in `account-service/.env`).


## Transaction Service integration

All dashboard figures are now live; the sample-data file was removed.

| Route | Page | Purpose |
|-------|------|---------|
| `/transactions` (`?accountId=`) | `pages/Transactions.tsx` | Server-side paged list; filter by type / status / account |
| `/transactions/transfer` (`?sourceAccountId=`) | `pages/NewTransfer.tsx` | Transfer form: active accounts only, fixed deposits cannot send, balance check |
| `/transactions/:id` | `pages/TransactionDetails.tsx` | Record with plain-English explanation of FAILED / REVERSED / NEEDS_REVIEW |
| `/accounts/:id` | `pages/AccountDetails.tsx` | Deposit / withdraw now go through Transaction Service (recorded + idempotent); Transfer button; history hides the `[TXN ...]` tag |
| `/` | `pages/Dashboard.tsx` | Total Transactions, Recent Transactions and Monthly chart from Transaction Service |
| `/settings` | `pages/Settings.tsx` | Health check for all three services |

| File | Purpose |
|------|---------|
| `types/transaction.ts` | Mirrors the Java DTOs / enums |
| `services/transactionService.ts` | All endpoints; sends `Idempotency-Key`; a replayed non-COMPLETED result is raised as an error |
| `hooks/useIdempotencyKey.ts` | One key per user action; kept for a retry only after a network error / 5xx, new key after an edit or a definite answer |
| `hooks/useTransactions.ts` | List / single transaction data |
| `utils/ledger.ts` | Splits `[TXN <ref> D/C/R]` from ledger descriptions |
| `test/transactionMock.ts` | MSW mock of the real Transaction Service contract (saga, idempotency) moving balances in the Account mock |

Configuration: `VITE_TRANSACTION_API_BASE_URL=http://localhost:8082` (dev, direct) or empty + nginx / Vite proxy
(`/api/v1/transactions`, `/transaction-service/actuator/health` -> `TRANSACTION_BACKEND_URL`).
