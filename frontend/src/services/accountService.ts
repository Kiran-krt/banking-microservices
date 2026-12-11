import { accountApiClient } from './api';
import { appConfig } from '../config';
import type { HealthResponse, PageResponse } from '../types/api';
import type {
  AccountResponse,
  AccountStatus,
  LedgerEntryResponse,
  MoneyRequest,
  OpenAccountRequest,
  StatusChangeRequest,
} from '../types/account';

/**
 * Account Service REST API (account-service/.../controller/AccountController.java)
 *
 *   POST  /api/v1/accounts                 open account        (ADMIN)        -> 201 AccountResponse
 *   GET   /api/v1/accounts/{id}            get account         (READER/ADMIN) -> 200 AccountResponse
 *   GET   /api/v1/accounts?customerId&status&page&size&sort    (READER/ADMIN) -> 200 PageResponse
 *   PATCH /api/v1/accounts/{id}/status     freeze/unfreeze/close (ADMIN)      -> 200 AccountResponse
 *   POST  /api/v1/accounts/{id}/deposit    deposit             (ADMIN)        -> 201 LedgerEntryResponse
 *   POST  /api/v1/accounts/{id}/withdraw   withdraw            (ADMIN)        -> 201 LedgerEntryResponse
 *   GET   /api/v1/accounts/{id}/entries    balance history     (READER/ADMIN) -> 200 PageResponse
 * There is no DELETE: accounts are closed, never deleted.
 */
const BASE = '/api/v1/accounts';
export const MAX_ACCOUNT_FETCH = 1000;

export interface AccountListQuery {
  page: number;
  size: number;
  sort?: string;
  customerId?: number | null;
  status?: AccountStatus | null;
}

const cleanText = (value?: string | null): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

export const accountService = {
  async list({ page, size, sort, customerId, status }: AccountListQuery): Promise<PageResponse<AccountResponse>> {
    const params: Record<string, string | number> = { page, size };
    if (sort) params.sort = sort;
    if (customerId) params.customerId = customerId;
    if (status) params.status = status;
    const { data } = await accountApiClient.get<PageResponse<AccountResponse>>(BASE, { params });
    return data;
  },

  async listAll(sort = 'id,desc'): Promise<PageResponse<AccountResponse>> {
    return accountService.list({ page: 0, size: MAX_ACCOUNT_FETCH, sort });
  },

  async listForCustomer(customerId: number): Promise<PageResponse<AccountResponse>> {
    return accountService.list({ page: 0, size: 100, sort: 'id,asc', customerId });
  },

  async getById(id: number): Promise<AccountResponse> {
    const { data } = await accountApiClient.get<AccountResponse>(`${BASE}/${id}`);
    return data;
  },

  async open(request: OpenAccountRequest): Promise<AccountResponse> {
    const body: OpenAccountRequest = {
      customerId: request.customerId,
      accountType: request.accountType,
      initialDeposit: request.initialDeposit ?? null,
    };
    const { data } = await accountApiClient.post<AccountResponse>(BASE, body);
    return data;
  },

  async deposit(id: number, request: MoneyRequest): Promise<LedgerEntryResponse> {
    const { data } = await accountApiClient.post<LedgerEntryResponse>(`${BASE}/${id}/deposit`, {
      amount: request.amount,
      description: cleanText(request.description),
    });
    return data;
  },

  async withdraw(id: number, request: MoneyRequest): Promise<LedgerEntryResponse> {
    const { data } = await accountApiClient.post<LedgerEntryResponse>(`${BASE}/${id}/withdraw`, {
      amount: request.amount,
      description: cleanText(request.description),
    });
    return data;
  },

  async changeStatus(id: number, request: StatusChangeRequest): Promise<AccountResponse> {
    const { data } = await accountApiClient.patch<AccountResponse>(`${BASE}/${id}/status`, {
      status: request.status,
      reason: cleanText(request.reason),
    });
    return data;
  },

  async entries(id: number, page: number, size: number): Promise<PageResponse<LedgerEntryResponse>> {
    const { data } = await accountApiClient.get<PageResponse<LedgerEntryResponse>>(`${BASE}/${id}/entries`, {
      params: { page, size, sort: 'id,desc' },
    });
    return data;
  },

  async health(): Promise<HealthResponse> {
    // Same-origin mode: /actuator belongs to Customer Service, so nginx / the Vite proxy expose
    // Account Service health under /account-service/actuator/health.
    const path = appConfig.accountApiBaseUrl ? '/actuator/health' : '/account-service/actuator/health';
    const { data } = await accountApiClient.get<HealthResponse>(path, { skipAuthRedirect: true });
    return data;
  },
};
