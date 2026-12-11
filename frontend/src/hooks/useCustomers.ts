import { ApiError } from '../services/api';
import { customerService, MAX_FETCH_SIZE } from '../services/customerService';
import type { CustomerResponse, CustomerStatus } from '../types/customer';
import { fullName } from '../utils/format';
import { useAsyncData } from './useAsyncData';

export interface CustomerQuery {
  page: number;
  size: number;
  sort: string;
  search: string;
  status: CustomerStatus | 'ALL';
}

interface CustomerListData {
  customers: CustomerResponse[];
  totalElements: number;
  totalPages: number;
  /** true when search/filter was applied in the browser (the backend has no search API yet) */
  filteredLocally: boolean;
  /** true when more customers exist than could be loaded for local filtering */
  truncated: boolean;
}

export interface CustomerListResult extends CustomerListData {
  loading: boolean;
  error: ApiError | null;
  reload: () => void;
}

export function matchesSearch(customer: CustomerResponse, term: string): boolean {
  const needle = term.trim().toLowerCase();
  if (!needle) return true;
  return [fullName(customer), customer.email, customer.phoneNumber, String(customer.id)].some((field) =>
    field.toLowerCase().includes(needle),
  );
}

function compare(a: CustomerResponse, b: CustomerResponse, sort: string): number {
  const [field, direction] = sort.split(',');
  const left = String(a[field as keyof CustomerResponse] ?? '');
  const right = String(b[field as keyof CustomerResponse] ?? '');
  const result =
    field === 'id' ? a.id - b.id : left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' });
  return direction === 'desc' ? -result : result;
}

/** Fetches one page of customers for the given query. */
export async function loadCustomers({ page, size, sort, search, status }: CustomerQuery): Promise<CustomerListData> {
  const local = search.trim() !== '' || status !== 'ALL';
  if (!local) {
    const result = await customerService.list({ page, size, sort });
    return {
      customers: result.content,
      totalElements: result.totalElements,
      totalPages: result.totalPages,
      filteredLocally: false,
      truncated: false,
    };
  }
  const result = await customerService.list({ page: 0, size: MAX_FETCH_SIZE, sort });
  const filtered = result.content
    .filter((c) => status === 'ALL' || c.status === status)
    .filter((c) => matchesSearch(c, search))
    .sort((a, b) => compare(a, b, sort));
  return {
    customers: filtered.slice(page * size, page * size + size),
    totalElements: filtered.length,
    totalPages: Math.ceil(filtered.length / size),
    filteredLocally: true,
    truncated: result.totalElements > result.content.length,
  };
}

/**
 * Loads customers from GET /api/v1/customers.
 * - No search/filter: true server-side pagination and sorting.
 * - Search or status filter: the backend has no search endpoint, so up to MAX_FETCH_SIZE customers are
 *   loaded and filtered/paginated in the browser (flagged with `filteredLocally`).
 */
export function useCustomers(query: CustomerQuery): CustomerListResult {
  const { data, loading, error, reload } = useAsyncData(() => loadCustomers(query), JSON.stringify(query));
  return {
    customers: data?.customers ?? [],
    totalElements: data?.totalElements ?? 0,
    totalPages: data?.totalPages ?? 0,
    filteredLocally: data?.filteredLocally ?? false,
    truncated: data?.truncated ?? false,
    loading,
    error,
    reload,
  };
}
