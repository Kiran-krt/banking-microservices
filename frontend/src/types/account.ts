/**
 * Types that mirror the Account Service Java DTOs exactly
 * (account-service/src/main/java/com/banking/account/dto and entity enums).
 */

/** entity/AccountType.java */
export type AccountType = 'SAVINGS' | 'CURRENT' | 'FIXED_DEPOSIT';
export const ACCOUNT_TYPES: readonly AccountType[] = ['SAVINGS', 'CURRENT', 'FIXED_DEPOSIT'];

/** entity/AccountStatus.java - ACTIVE <-> FROZEN, ACTIVE/FROZEN -> CLOSED (final) */
export type AccountStatus = 'ACTIVE' | 'FROZEN' | 'CLOSED';
export const ACCOUNT_STATUSES: readonly AccountStatus[] = ['ACTIVE', 'FROZEN', 'CLOSED'];

/** entity/EntryType.java */
export type EntryType = 'CREDIT' | 'DEBIT';

/** dto/OpenAccountRequest.java - POST /api/v1/accounts */
export interface OpenAccountRequest {
  customerId: number;
  accountType: AccountType;
  /** optional, >= 0, max 2 decimals */
  initialDeposit?: number | null;
}

/** dto/MoneyRequest.java - POST /api/v1/accounts/{id}/deposit and /withdraw */
export interface MoneyRequest {
  /** >= 0.01, max 2 decimals */
  amount: number;
  description?: string | null;
}

/** dto/StatusChangeRequest.java - PATCH /api/v1/accounts/{id}/status */
export interface StatusChangeRequest {
  status: AccountStatus;
  reason?: string | null;
}

/** dto/AccountResponse.java (null fields are omitted by the backend) */
export interface AccountResponse {
  id: number;
  accountNumber: string;
  customerId: number;
  accountType: AccountType;
  currency: string;
  balance: number;
  status: AccountStatus;
  createdAt: string;
  updatedAt: string;
  closedAt?: string;
}

/** dto/LedgerEntryResponse.java */
export interface LedgerEntryResponse {
  id: number;
  reference: string;
  accountId: number;
  entryType: EntryType;
  amount: number;
  balanceAfter: number;
  description?: string;
  createdAt: string;
}

/** Business limits configured in Account Service (application.yml defaults). */
export const ACCOUNT_LIMITS = {
  maxTransactionAmount: 1_000_000,
  fixedDepositMinimum: 1_000,
  descriptionMaxLength: 140,
} as const;

/** Allowed status changes (same table as AccountStatus.canChangeTo in Java). */
export function canChangeStatus(from: AccountStatus, to: AccountStatus): boolean {
  if (from === 'ACTIVE') return to === 'FROZEN' || to === 'CLOSED';
  if (from === 'FROZEN') return to === 'ACTIVE' || to === 'CLOSED';
  return false;
}

export const accountTypeLabel = (type: AccountType): string =>
  ({ SAVINGS: 'Savings', CURRENT: 'Current', FIXED_DEPOSIT: 'Fixed deposit' })[type];
