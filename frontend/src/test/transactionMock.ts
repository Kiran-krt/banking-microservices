import { http, HttpResponse } from 'msw';
import type { ErrorResponse } from '../types/api';
import type {
  CashRequest,
  MonthlySummary,
  TransactionResponse,
  TransactionStatus,
  TransactionType,
  TransferRequest,
} from '../types/transaction';
import { getAccounts, moveMoney, type MoneyFailure } from './accountMock';

/**
 * Mock of the REAL Transaction Service contract (TransactionController + TransactionServiceImpl):
 * same paths, JSON fields, status codes, roles, Idempotency-Key behaviour and transfer saga
 * (debit -> credit -> refund on failure). Money is moved in the mocked Account Service data.
 */
let txns: TransactionResponse[] = [];
let nextId = 1;
const byKey = new Map<string, TransactionResponse>();
/** Every Idempotency-Key header received, in order (lets tests check retry behaviour). */
export const receivedKeys: string[] = [];

export function resetTransactions(): void {
  txns = [];
  nextId = 1;
  byKey.clear();
  receivedKeys.length = 0;
}

export function getTransactions(): TransactionResponse[] {
  return txns;
}

export function makeTransaction(overrides: Partial<TransactionResponse> = {}): TransactionResponse {
  const id = overrides.id ?? nextId++;
  const now = new Date().toISOString();
  return {
    id,
    reference: `${String(id).padStart(8, '0')}-aaaa-bbbb-cccc-000000000000`,
    type: 'DEPOSIT',
    status: 'COMPLETED',
    targetAccountId: 1,
    targetAccountNumber: '100000000001',
    targetCustomerId: 1,
    amount: 100,
    currency: 'INR',
    initiatedBy: 'admin',
    createdAt: now,
    updatedAt: now,
    completedAt: now,
    ...overrides,
  };
}

export function seedTransactions(list: TransactionResponse[]): void {
  txns = [...list];
  nextId = Math.max(0, ...list.map((t) => t.id)) + 1;
}

function error(status: number, message: string, path: string, code?: string, transactionId?: number, fieldErrors?: Record<string, string>) {
  const body: ErrorResponse = {
    timestamp: new Date().toISOString(),
    status,
    error: { 400: 'Bad Request', 404: 'Not Found', 422: 'Unprocessable Entity', 503: 'Service Unavailable' }[status] ?? 'Error',
    ...(code ? { code } : {}),
    message,
    path,
    correlationId: 'test-correlation-id',
    ...(transactionId ? { transactionId } : {}),
    ...(fieldErrors ? { fieldErrors } : {}),
  };
  return HttpResponse.json(body, { status });
}

const isFailure = (r: unknown): r is MoneyFailure => typeof r === 'object' && r !== null && 'code' in r && 'status' in r;

type Role = 'ADMIN' | 'READER' | null;

export function transactionHandlers(roleOf: (r: Request) => Role) {
  const BASE = '*/api/v1/transactions';
  const PATH = '/api/v1/transactions';

  const validate = (amount: number | undefined, description?: string | null) => {
    const fieldErrors: Record<string, string> = {};
    if (amount == null) fieldErrors.amount = 'Amount is required';
    else if (amount < 0.01) fieldErrors.amount = 'Amount must be at least 0.01';
    else if (amount > 1_000_000) fieldErrors.amount = 'Amount cannot exceed 1000000.00';
    else if (Math.abs(Math.round(amount * 100) - amount * 100) > 1e-6) fieldErrors.amount = 'Amount must have at most 2 decimal places';
    if (description && description.length > 90) fieldErrors.description = 'Description must be at most 90 characters';
    return Object.keys(fieldErrors).length ? fieldErrors : null;
  };

  /** Shared start of every POST: auth, key replay, account lookup. Returns a Response to send, or null. */
  const begin = (request: Request, type: TransactionType, sourceId: number | null, targetId: number | null, amount: number) => {
    const role = roleOf(request);
    if (!role) return new HttpResponse(null, { status: 401 });
    if (role !== 'ADMIN') return new HttpResponse(null, { status: 403 });
    const key = request.headers.get('Idempotency-Key');
    if (key) {
      receivedKeys.push(key);
      const existing = byKey.get(key);
      if (existing) {
        const same =
          existing.type === type &&
          (existing.sourceAccountId ?? null) === sourceId &&
          (existing.targetAccountId ?? null) === targetId &&
          existing.amount === amount;
        return same
          ? HttpResponse.json(existing, { status: 200 })
          : error(422, 'This Idempotency-Key was already used for a different request', PATH, 'IDEMPOTENCY_KEY_REUSED');
      }
    }
    return null;
  };

  const record = (request: Request, t: TransactionResponse) => {
    txns.push(t);
    const key = request.headers.get('Idempotency-Key');
    if (key) byKey.set(key, t);
    return t;
  };

  const finish = (t: TransactionResponse, status: TransactionStatus, failure?: { code: string; reason: string }) => {
    const now = new Date().toISOString();
    t.status = status;
    t.updatedAt = now;
    if (status === 'COMPLETED') t.completedAt = now;
    if (failure) {
      t.failureCode = failure.code;
      t.failureReason = failure.reason;
    }
  };

  const account = (id: number) => getAccounts().find((a) => a.id === id);

  const newTxn = (type: TransactionType, amount: number, description?: string | null): TransactionResponse => {
    const t = makeTransaction({ type, amount, status: 'PENDING', ...(description?.trim() ? { description: description.trim() } : {}) });
    delete t.targetAccountId;
    delete t.targetAccountNumber;
    delete t.targetCustomerId;
    delete t.completedAt;
    return t;
  };

  const cash = (type: 'DEPOSIT' | 'WITHDRAWAL') =>
    http.post(`${BASE}/${type === 'DEPOSIT' ? 'deposits' : 'withdrawals'}`, async ({ request }) => {
      const body = (await request.json()) as CashRequest;
      const errors = { ...(validate(body.amount, body.description) ?? {}), ...(body.accountId ? {} : { accountId: 'Account is required' }) };
      const fieldErrors = Object.keys(errors).length ? errors : null;
      const early = begin(request, type, type === 'WITHDRAWAL' ? body.accountId : null, type === 'DEPOSIT' ? body.accountId : null, body.amount);
      if (early) return early;
      if (fieldErrors) return error(400, 'Validation failed', PATH, undefined, undefined, fieldErrors);
      const acc = account(body.accountId);
      if (!acc) return error(422, `Account ${body.accountId} does not exist`, PATH, 'ACCOUNT_NOT_FOUND');
      const t = newTxn(type, body.amount, body.description);
      const side = { id: acc.id, number: acc.accountNumber, customer: acc.customerId };
      if (type === 'DEPOSIT') Object.assign(t, { targetAccountId: side.id, targetAccountNumber: side.number, targetCustomerId: side.customer });
      else Object.assign(t, { sourceAccountId: side.id, sourceAccountNumber: side.number, sourceCustomerId: side.customer });
      record(request, t);
      const tag = `[TXN ${t.reference} ${type === 'DEPOSIT' ? 'C' : 'D'}]`;
      const result = moveMoney(acc.id, type === 'DEPOSIT' ? 'deposit' : 'withdraw', body.amount, t.description ? `${tag} ${t.description}` : tag);
      if (isFailure(result)) {
        finish(t, 'FAILED', { code: result.code, reason: result.message });
        return error(422, result.message, PATH, result.code, t.id);
      }
      finish(t, 'COMPLETED');
      return HttpResponse.json(t, { status: 201, headers: { Location: `${PATH}/${t.id}` } });
    });

  return [
    http.get('*/transaction-service/actuator/health', () => HttpResponse.json({ status: 'UP' })),

    http.post(`${BASE}/transfers`, async ({ request }) => {
      const body = (await request.json()) as TransferRequest;
      const fieldErrors = validate(body.amount, body.description);
      const early = begin(request, 'TRANSFER', body.sourceAccountId, body.targetAccountId, body.amount);
      if (early) return early;
      if (fieldErrors) return error(400, 'Validation failed', PATH, undefined, undefined, fieldErrors);
      if (body.sourceAccountId === body.targetAccountId)
        return error(422, 'Source and target account must be different', PATH, 'SAME_ACCOUNT');
      const src = account(body.sourceAccountId);
      const dst = account(body.targetAccountId);
      if (!src) return error(422, `Account ${body.sourceAccountId} does not exist`, PATH, 'ACCOUNT_NOT_FOUND');
      if (!dst) return error(422, `Account ${body.targetAccountId} does not exist`, PATH, 'ACCOUNT_NOT_FOUND');
      const t = Object.assign(newTxn('TRANSFER', body.amount, body.description), {
        sourceAccountId: src.id,
        sourceAccountNumber: src.accountNumber,
        sourceCustomerId: src.customerId,
        targetAccountId: dst.id,
        targetAccountNumber: dst.accountNumber,
        targetCustomerId: dst.customerId,
      });
      record(request, t);
      const desc = (step: string) => `[TXN ${t.reference} ${step}]${t.description ? ` ${t.description}` : ''}`;
      const debit = moveMoney(src.id, 'withdraw', body.amount, desc('D'));
      if (isFailure(debit)) {
        finish(t, 'FAILED', { code: debit.code, reason: debit.message });
        return error(422, debit.message, PATH, debit.code, t.id);
      }
      const credit = moveMoney(dst.id, 'deposit', body.amount, desc('C'));
      if (isFailure(credit)) {
        const refund = moveMoney(src.id, 'deposit', body.amount, desc('R'));
        if (isFailure(refund)) {
          finish(t, 'NEEDS_REVIEW', { code: 'TRANSACTION_NEEDS_REVIEW', reason: 'refund failed' });
          return error(503, `The transaction could not be confirmed and was sent for review. Reference ${t.reference}`, PATH, 'TRANSACTION_NEEDS_REVIEW', t.id);
        }
        finish(t, 'REVERSED', { code: credit.code, reason: credit.message });
        return error(
          422,
          `Transfer failed: ${credit.message}. The amount was returned to account ${src.accountNumber}.`,
          PATH,
          'TRANSFER_REVERSED',
          t.id,
        );
      }
      finish(t, 'COMPLETED');
      return HttpResponse.json(t, { status: 201, headers: { Location: `${PATH}/${t.id}` } });
    }),

    cash('DEPOSIT'),
    cash('WITHDRAWAL'),

    http.get(`${BASE}/summary`, ({ request }) => {
      if (!roleOf(request)) return new HttpResponse(null, { status: 401 });
      const months = Number(new URL(request.url).searchParams.get('months') ?? 6);
      const now = new Date();
      const result: MonthlySummary[] = [];
      for (let i = months - 1; i >= 0; i--) {
        const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
        const month = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
        const done = txns.filter((t) => t.status === 'COMPLETED' && t.createdAt.startsWith(month));
        result.push({
          month,
          count: done.length,
          totalAmount: done.reduce((s, t) => s + t.amount, 0),
          deposits: done.filter((t) => t.type === 'DEPOSIT').length,
          withdrawals: done.filter((t) => t.type === 'WITHDRAWAL').length,
          transfers: done.filter((t) => t.type === 'TRANSFER').length,
        });
      }
      return HttpResponse.json(result);
    }),

    http.get(`${BASE}/:id`, ({ request, params }) => {
      if (!roleOf(request)) return new HttpResponse(null, { status: 401 });
      const t = txns.find((x) => x.id === Number(params.id));
      return t ? HttpResponse.json(t) : error(404, `Transaction not found with id: ${String(params.id)}`, `${PATH}/${String(params.id)}`);
    }),

    http.get(BASE, ({ request }) => {
      if (!roleOf(request)) return new HttpResponse(null, { status: 401 });
      const q = new URL(request.url).searchParams;
      const page = Number(q.get('page') ?? 0);
      const size = Number(q.get('size') ?? 20);
      const accountId = Number(q.get('accountId')) || null;
      const customerId = Number(q.get('customerId')) || null;
      const filtered = txns
        .filter((t) => !accountId || t.sourceAccountId === accountId || t.targetAccountId === accountId)
        .filter((t) => !customerId || t.sourceCustomerId === customerId || t.targetCustomerId === customerId)
        .filter((t) => !q.get('type') || t.type === q.get('type'))
        .filter((t) => !q.get('status') || t.status === q.get('status'))
        .sort((a, b) => b.id - a.id);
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
  ];
}
