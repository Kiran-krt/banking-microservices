import { ApiError, newIdempotencyKey, transactionApiClient } from './api';
import { appConfig } from '../config';
import type { HealthResponse, PageResponse } from '../types/api';
import type {
  CashRequest,
  MonthlySummary,
  TransactionResponse,
  TransactionStatus,
  TransactionType,
  TransferRequest,
} from '../types/transaction';

/**
 * Transaction Service REST API (transaction-service/.../controller/TransactionController.java)
 *
 *   POST /api/v1/transactions/transfers     transfer        (ADMIN)        -> 201 (200 when the Idempotency-Key was used before)
 *   POST /api/v1/transactions/deposits      deposit         (ADMIN)        -> 201 / 200
 *   POST /api/v1/transactions/withdrawals   withdrawal      (ADMIN)        -> 201 / 200
 *   GET  /api/v1/transactions/{id}                          (READER/ADMIN)
 *   GET  /api/v1/transactions?accountId&customerId&type&status&page&size&sort
 *   GET  /api/v1/transactions/summary?months=6              (READER/ADMIN)
 *
 * Every POST sends an Idempotency-Key. Callers create ONE key per user action and pass the same key
 * again when the user retries, so a retry or double click never moves money twice.
 */
const BASE = '/api/v1/transactions';

export interface TransactionListQuery {
  page: number;
  size: number;
  sort?: string;
  accountId?: number | null;
  customerId?: number | null;
  type?: TransactionType | null;
  status?: TransactionStatus | null;
}

const cleanText = (value?: string | null): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

const headers = (key: string) => ({ 'Idempotency-Key': key });

/**
 * A replayed Idempotency-Key returns the stored transaction with HTTP 200 even when it did not complete.
 * Treat every non-COMPLETED result as an error so the UI never reports success for it.
 */
function requireCompleted(t: TransactionResponse): TransactionResponse {
  if (t.status === 'COMPLETED') return t;
  throw new ApiError(
    t.status === 'NEEDS_REVIEW' ? 503 : 422,
    t.failureReason ?? 'The transaction did not complete.',
    {},
    undefined,
    t.failureCode,
    t.id,
  );
}

/**
 * Keep the same Idempotency-Key for a retry only when the outcome is unknown (network error / 5xx);
 * after a definite answer the next attempt is a new request and needs a new key.
 */
export function keepKeyForRetry(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 0 || error.status >= 500);
}

export const transactionService = {
  async transfer(request: TransferRequest, idempotencyKey = newIdempotencyKey()): Promise<TransactionResponse> {
    const { data } = await transactionApiClient.post<TransactionResponse>(
      `${BASE}/transfers`,
      {
        sourceAccountId: request.sourceAccountId,
        targetAccountId: request.targetAccountId,
        amount: request.amount,
        description: cleanText(request.description),
      },
      { headers: headers(idempotencyKey) },
    );
    return requireCompleted(data);
  },

  async deposit(request: CashRequest, idempotencyKey = newIdempotencyKey()): Promise<TransactionResponse> {
    const { data } = await transactionApiClient.post<TransactionResponse>(
      `${BASE}/deposits`,
      { accountId: request.accountId, amount: request.amount, description: cleanText(request.description) },
      { headers: headers(idempotencyKey) },
    );
    return requireCompleted(data);
  },

  async withdraw(request: CashRequest, idempotencyKey = newIdempotencyKey()): Promise<TransactionResponse> {
    const { data } = await transactionApiClient.post<TransactionResponse>(
      `${BASE}/withdrawals`,
      { accountId: request.accountId, amount: request.amount, description: cleanText(request.description) },
      { headers: headers(idempotencyKey) },
    );
    return requireCompleted(data);
  },

  async getById(id: number): Promise<TransactionResponse> {
    const { data } = await transactionApiClient.get<TransactionResponse>(`${BASE}/${id}`);
    return data;
  },

  async list({ page, size, sort, accountId, customerId, type, status }: TransactionListQuery): Promise<PageResponse<TransactionResponse>> {
    const params: Record<string, string | number> = { page, size };
    if (sort) params.sort = sort;
    if (accountId) params.accountId = accountId;
    if (customerId) params.customerId = customerId;
    if (type) params.type = type;
    if (status) params.status = status;
    const { data } = await transactionApiClient.get<PageResponse<TransactionResponse>>(BASE, { params });
    return data;
  },

  async summary(months = 6): Promise<MonthlySummary[]> {
    const { data } = await transactionApiClient.get<MonthlySummary[]>(`${BASE}/summary`, { params: { months } });
    return data;
  },

  async health(): Promise<HealthResponse> {
    // Same-origin mode: nginx / the Vite proxy expose Transaction Service health under this prefix.
    const path = appConfig.transactionApiBaseUrl ? '/actuator/health' : '/transaction-service/actuator/health';
    const { data } = await transactionApiClient.get<HealthResponse>(path, { skipAuthRedirect: true });
    return data;
  },
};
