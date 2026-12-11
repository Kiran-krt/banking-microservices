import { accountService, type AccountListQuery } from '../services/accountService';
import { customerService } from '../services/customerService';
import type { AccountResponse } from '../types/account';
import { ApiError } from '../services/api';
import { fullName } from '../utils/format';
import { useAsyncData } from './useAsyncData';

/** Page of accounts from GET /api/v1/accounts (server-side filters and paging). */
export function useAccounts(query: AccountListQuery) {
  const { data, loading, error, reload } = useAsyncData(() => accountService.list(query), JSON.stringify(query));
  return {
    accounts: data?.content ?? [],
    totalElements: data?.totalElements ?? 0,
    totalPages: data?.totalPages ?? 0,
    loading,
    error,
    reload,
  };
}

/** One account (GET /api/v1/accounts/{id}). */
export function useAccount(id: number | null) {
  const valid = id !== null && Number.isInteger(id) && id > 0;
  const { data, loading, error, reload } = useAsyncData<AccountResponse>(
    () => (valid ? accountService.getById(id) : Promise.reject(new ApiError(400, 'Invalid account ID.'))),
    `account:${String(id)}`,
  );
  return { account: data, loading, error, reload };
}

/** Accounts of one customer (used on the customer details page). */
export function useCustomerAccounts(customerId: number | null) {
  const { data, loading, error, reload } = useAsyncData(
    () => (customerId ? accountService.listForCustomer(customerId) : Promise.resolve(null)),
    `customer-accounts:${String(customerId)}`,
  );
  return { accounts: data?.content ?? [], loading, error, reload };
}

/**
 * Customer id -> display name, loaded from Customer Service (up to 1,000 customers).
 * If Customer Service is unavailable the map is empty and pages fall back to showing the id.
 */
export function useCustomerNames() {
  const { data, loading, error } = useAsyncData(async () => {
    const page = await customerService.listAll('lastName,asc');
    return page.content;
  }, 'customer-names');
  const customers = data ?? [];
  const names = new Map(customers.map((c) => [c.id, fullName(c)]));
  return { customers, names, loading, error };
}
