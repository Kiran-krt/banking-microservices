import { http, HttpResponse } from 'msw';
import type { ErrorResponse } from '../types/api';
import type {
  AccountResponse,
  AccountStatus,
  LedgerEntryResponse,
  MoneyRequest,
  OpenAccountRequest,
  StatusChangeRequest,
} from '../types/account';
import { canChangeStatus } from '../types/account';
import type { CustomerResponse } from '../types/customer';

/**
 * Mock of the REAL Account Service contract (AccountController + AccountServiceImpl + GlobalExceptionHandler):
 * same paths, JSON fields, status codes, roles, business rules and error codes.
 * Customer eligibility is checked against the mocked Customer Service data, like the real CustomerClient does.
 */
let accounts: AccountResponse[] = [];
let entries: LedgerEntryResponse[] = [];
let nextAccountId = 1;
let nextEntryId = 1;

export function makeAccount(overrides: Partial<AccountResponse> = {}): AccountResponse {
  const id = overrides.id ?? nextAccountId++;
  const now = new Date().toISOString();
  return {
    id,
    accountNumber: String(100000000000 + id),
    customerId: 1,
    accountType: 'SAVINGS',
    currency: 'INR',
    balance: 0,
    status: 'ACTIVE',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export function seedAccounts(list: AccountResponse[]): void {
  accounts = [...list];
  nextAccountId = Math.max(0, ...list.map((a) => a.id)) + 1;
}

export function getAccounts(): AccountResponse[] {
  return accounts;
}

export function getEntries(): LedgerEntryResponse[] {
  return entries;
}

export function resetAccounts(): void {
  accounts = [];
  entries = [];
  nextAccountId = 1;
  nextEntryId = 1;
}

function error(status: number, message: string, path: string, code?: string, fieldErrors?: Record<string, string>) {
  const body: ErrorResponse = {
    timestamp: new Date().toISOString(),
    status,
    error: { 400: 'Bad Request', 403: 'Forbidden', 404: 'Not Found', 422: 'Unprocessable Entity', 503: 'Service Unavailable' }[status] ?? 'Error',
    ...(code ? { code } : {}),
    message,
    path,
    correlationId: 'test-correlation-id',
    ...(fieldErrors ? { fieldErrors } : {}),
  };
  return HttpResponse.json(body, { status });
}

const MAX = 1_000_000;
const FD_MIN = 1_000;
const twoDecimals = (n: number) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6;

function addEntry(account: AccountResponse, type: 'CREDIT' | 'DEBIT', amount: number, description?: string | null) {
  const entry: LedgerEntryResponse = {
    id: nextEntryId++,
    reference: `ref-${nextEntryId}-0000-0000`,
    accountId: account.id,
    entryType: type,
    amount,
    balanceAfter: account.balance,
    ...(description ? { description } : {}),
    createdAt: new Date().toISOString(),
  };
  entries.push(entry);
  return entry;
}

export type MoneyFailure = { status: number; code: string; message: string };

/**
 * Same rules as AccountServiceImpl.deposit/withdraw. Used by the Account Service mock handlers and by the
 * Transaction Service mock (which, like the real service, moves money through Account Service).
 */
export function moveMoney(
  id: number,
  type: 'deposit' | 'withdraw',
  amount: number,
  description?: string | null,
): LedgerEntryResponse | MoneyFailure {
  const account = accounts.find((a) => a.id === id);
  if (!account) return { status: 404, code: 'NOT_FOUND', message: `Account not found with id: ${id}` };
  if (amount > MAX) return { status: 422, code: 'LIMIT_EXCEEDED', message: `Amount exceeds the single transaction limit of ${MAX}` };
  if (account.status !== 'ACTIVE')
    return { status: 422, code: 'ACCOUNT_NOT_ACTIVE', message: `Cannot ${type} ${type === 'deposit' ? 'into' : 'from'} an account that is ${account.status}` };
  if (type === 'withdraw') {
    if (account.accountType === 'FIXED_DEPOSIT')
      return { status: 422, code: 'WITHDRAWAL_NOT_ALLOWED', message: 'Withdrawals are not allowed from a fixed deposit account' };
    if (amount > account.balance)
      return { status: 422, code: 'INSUFFICIENT_FUNDS', message: `Insufficient funds in account ${account.accountNumber}` };
    account.balance = Math.round((account.balance - amount) * 100) / 100;
  } else {
    account.balance = Math.round((account.balance + amount) * 100) / 100;
  }
  account.updatedAt = new Date().toISOString();
  // Same as AccountServiceImpl.describe(): blank description -> "Deposit" / "Withdrawal"
  const text = description?.trim() || (type === 'deposit' ? 'Deposit' : 'Withdrawal');
  return addEntry(account, type === 'deposit' ? 'CREDIT' : 'DEBIT', amount, text);
}

type Role = 'ADMIN' | 'READER' | null;

export function accountHandlers(roleOf: (r: Request) => Role, customers: () => CustomerResponse[]) {
  const BASE = '*/api/v1/accounts';
  const auth = (request: Request, write: boolean) => {
    const role = roleOf(request);
    if (!role) return new HttpResponse(null, { status: 401 });
    if (write && role !== 'ADMIN') return new HttpResponse(null, { status: 403 });
    return null;
  };
  const find = (id: number) => accounts.find((a) => a.id === id);
  const notFound = (id: number) => error(404, `Account not found with id: ${id}`, `/api/v1/accounts/${id}`);

  const money = (type: 'deposit' | 'withdraw') =>
    http.post(`${BASE}/:id/${type}`, async ({ request, params }) => {
      const denied = auth(request, true);
      if (denied) return denied;
      const id = Number(params.id);
      const path = `/api/v1/accounts/${id}/${type}`;
      const body = (await request.json()) as MoneyRequest;
      if (body.amount == null || body.amount < 0.01 || !twoDecimals(body.amount)) {
        return error(400, 'Validation failed', path, undefined, { amount: 'must be at least 0.01 with 2 decimals' });
      }
      const result = moveMoney(id, type, body.amount, body.description);
      if ('code' in result) return error(result.status, result.message, path, result.code === 'NOT_FOUND' ? undefined : result.code);
      return HttpResponse.json(result, { status: 201 });
    });

  return [
    http.get('*/account-service/actuator/health', () => HttpResponse.json({ status: 'UP' })),

    http.get(BASE, ({ request }) => {
      const denied = auth(request, false);
      if (denied) return denied;
      const url = new URL(request.url);
      const page = Number(url.searchParams.get('page') ?? 0);
      const size = Number(url.searchParams.get('size') ?? 20);
      const customerId = url.searchParams.get('customerId');
      const status = url.searchParams.get('status') as AccountStatus | null;
      const [field, dir] = (url.searchParams.get('sort') ?? 'id,desc').split(',');
      const filtered = accounts
        .filter((a) => (customerId ? a.customerId === Number(customerId) : true))
        .filter((a) => (status ? a.status === status : true))
        .sort((a, b) => {
          const res = field === 'balance' ? a.balance - b.balance : a.id - b.id;
          return dir === 'desc' ? -res : res;
        });
      const totalPages = Math.ceil(filtered.length / size);
      return HttpResponse.json({
        content: filtered.slice(page * size, page * size + size),
        page,
        size,
        totalElements: filtered.length,
        totalPages,
        last: page >= totalPages - 1,
      });
    }),

    http.get(`${BASE}/:id/entries`, ({ request, params }) => {
      const denied = auth(request, false);
      if (denied) return denied;
      const id = Number(params.id);
      if (!find(id)) return notFound(id);
      const url = new URL(request.url);
      const page = Number(url.searchParams.get('page') ?? 0);
      const size = Number(url.searchParams.get('size') ?? 20);
      const list = entries.filter((e) => e.accountId === id).sort((a, b) => b.id - a.id);
      const totalPages = Math.ceil(list.length / size);
      return HttpResponse.json({
        content: list.slice(page * size, page * size + size),
        page,
        size,
        totalElements: list.length,
        totalPages,
        last: page >= totalPages - 1,
      });
    }),

    http.get(`${BASE}/:id`, ({ request, params }) => {
      const denied = auth(request, false);
      if (denied) return denied;
      const id = Number(params.id);
      const account = find(id);
      return account ? HttpResponse.json(account) : notFound(id);
    }),

    http.post(BASE, async ({ request }) => {
      const denied = auth(request, true);
      if (denied) return denied;
      const path = '/api/v1/accounts';
      const body = (await request.json()) as OpenAccountRequest;
      if (!body.customerId || !body.accountType) {
        return error(400, 'Validation failed', path, undefined, {
          ...(body.customerId ? {} : { customerId: 'Customer ID is required' }),
          ...(body.accountType ? {} : { accountType: 'Account type is required' }),
        });
      }
      const customer = customers().find((c) => c.id === body.customerId);
      if (!customer)
        return error(422, `Customer ${body.customerId} does not exist`, path, 'CUSTOMER_NOT_ELIGIBLE');
      if (customer.status !== 'ACTIVE')
        return error(422, `Customer ${customer.id} is ${customer.status} and cannot open an account`, path, 'CUSTOMER_NOT_ELIGIBLE');
      const initial = body.initialDeposit ?? 0;
      if (body.accountType === 'FIXED_DEPOSIT' && initial < FD_MIN)
        return error(422, `A fixed deposit needs an initial deposit of at least ${FD_MIN}`, path, 'FD_MINIMUM_NOT_MET');
      if (initial > MAX) return error(422, `Amount exceeds the single transaction limit of ${MAX}`, path, 'LIMIT_EXCEEDED');
      const account = makeAccount({ customerId: customer.id, accountType: body.accountType, balance: initial });
      accounts.push(account);
      if (initial > 0) addEntry(account, 'CREDIT', initial, 'Initial deposit');
      return HttpResponse.json(account, { status: 201, headers: { Location: `/api/v1/accounts/${account.id}` } });
    }),

    http.patch(`${BASE}/:id/status`, async ({ request, params }) => {
      const denied = auth(request, true);
      if (denied) return denied;
      const id = Number(params.id);
      const path = `/api/v1/accounts/${id}/status`;
      const body = (await request.json()) as StatusChangeRequest;
      const account = find(id);
      if (!account) return notFound(id);
      if (!canChangeStatus(account.status, body.status))
        return error(422, `Cannot change account status from ${account.status} to ${body.status}`, path, 'INVALID_STATUS_CHANGE');
      if (body.status === 'CLOSED' && account.balance !== 0)
        return error(422, 'Account balance must be zero before closing', path, 'BALANCE_NOT_ZERO');
      account.status = body.status;
      account.updatedAt = new Date().toISOString();
      if (body.status === 'CLOSED') account.closedAt = account.updatedAt;
      return HttpResponse.json(account);
    }),

    money('deposit'),
    money('withdraw'),
  ];
}
