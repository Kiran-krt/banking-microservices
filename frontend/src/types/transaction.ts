/**
 * Types that mirror the Transaction Service Java DTOs exactly
 * (transaction-service/src/main/java/com/banking/transaction/dto and entity enums).
 */

/** entity/TransactionType.java */
export type TransactionType = 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER';
export const TRANSACTION_TYPES: readonly TransactionType[] = ['DEPOSIT', 'WITHDRAWAL', 'TRANSFER'];

/** entity/TransactionStatus.java */
export type TransactionStatus = 'PENDING' | 'COMPLETED' | 'FAILED' | 'REVERSED' | 'NEEDS_REVIEW';
export const TRANSACTION_STATUSES: readonly TransactionStatus[] = [
  'PENDING',
  'COMPLETED',
  'FAILED',
  'REVERSED',
  'NEEDS_REVIEW',
];

/** dto/TransferRequest.java - POST /api/v1/transactions/transfers */
export interface TransferRequest {
  sourceAccountId: number;
  targetAccountId: number;
  /** 0.01 - 1,000,000.00, max 2 decimals */
  amount: number;
  /** max 90 characters */
  description?: string | null;
}

/** dto/CashRequest.java - POST /api/v1/transactions/deposits and /withdrawals */
export interface CashRequest {
  accountId: number;
  amount: number;
  description?: string | null;
}

/** dto/TransactionResponse.java (null fields are omitted by the backend) */
export interface TransactionResponse {
  id: number;
  reference: string;
  type: TransactionType;
  status: TransactionStatus;
  sourceAccountId?: number;
  sourceAccountNumber?: string;
  sourceCustomerId?: number;
  targetAccountId?: number;
  targetAccountNumber?: string;
  targetCustomerId?: number;
  amount: number;
  currency: string;
  description?: string;
  failureCode?: string;
  failureReason?: string;
  initiatedBy: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

/** dto/MonthlySummary.java - GET /api/v1/transactions/summary */
export interface MonthlySummary {
  /** "2026-12" */
  month: string;
  count: number;
  totalAmount: number;
  deposits: number;
  withdrawals: number;
  transfers: number;
}

export const TRANSACTION_LIMITS = {
  maxAmount: 1_000_000,
  descriptionMaxLength: 90,
} as const;

export const transactionTypeLabel = (type: TransactionType): string =>
  ({ DEPOSIT: 'Deposit', WITHDRAWAL: 'Withdrawal', TRANSFER: 'Transfer' })[type];

export const transactionStatusLabel = (status: TransactionStatus): string =>
  ({ PENDING: 'Pending', COMPLETED: 'Completed', FAILED: 'Failed', REVERSED: 'Reversed', NEEDS_REVIEW: 'Needs review' })[
    status
  ];

/**
 * Direction of money for one account: + when the account received money, - when it paid.
 * Used to show signed amounts in account-centric lists.
 */
export function directionFor(t: TransactionResponse, accountId?: number): 'in' | 'out' | 'neutral' {
  if (accountId === undefined) return t.type === 'DEPOSIT' ? 'in' : t.type === 'WITHDRAWAL' ? 'out' : 'neutral';
  if (t.targetAccountId === accountId) return 'in';
  if (t.sourceAccountId === accountId) return 'out';
  return 'neutral';
}
