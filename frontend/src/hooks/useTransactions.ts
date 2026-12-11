import { transactionService, type TransactionListQuery } from '../services/transactionService';
import { ApiError } from '../services/api';
import type { TransactionResponse } from '../types/transaction';
import { useAsyncData } from './useAsyncData';

/** Page of transactions from GET /api/v1/transactions (server-side filters and paging). */
export function useTransactions(query: TransactionListQuery, refreshKey = 0) {
  const { data, loading, error, reload } = useAsyncData(
    () => transactionService.list(query),
    `${JSON.stringify(query)}#${refreshKey}`,
  );
  return {
    transactions: data?.content ?? [],
    totalElements: data?.totalElements ?? 0,
    totalPages: data?.totalPages ?? 0,
    loading,
    error,
    reload,
  };
}

/** One transaction (GET /api/v1/transactions/{id}). */
export function useTransaction(id: number | null) {
  const valid = id !== null && Number.isInteger(id) && id > 0;
  const { data, loading, error, reload } = useAsyncData<TransactionResponse>(
    () => (valid ? transactionService.getById(id) : Promise.reject(new ApiError(400, 'Invalid transaction ID.'))),
    `transaction:${String(id)}`,
  );
  return { transaction: data, loading, error, reload };
}
