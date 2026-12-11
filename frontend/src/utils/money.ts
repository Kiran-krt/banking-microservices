import { ACCOUNT_LIMITS, type AccountType } from '../types/account';

/**
 * Money input rules that mirror the Account Service DTO annotations:
 * @DecimalMin("0.01") / @DecimalMin("0.00"), @Digits(integer = 15, fraction = 2), plus business limits.
 */
const AMOUNT_PATTERN = /^\d{1,15}(\.\d{1,2})?$/;

/** Parses user input such as "1,250.50" into a number; returns null when it is not a valid amount format. */
export function parseAmount(input: string): number | null {
  const cleaned = input.replace(/,/g, '').trim();
  if (!AMOUNT_PATTERN.test(cleaned)) return null;
  return Number(cleaned);
}

/** Validates a deposit/withdraw amount. Returns an error message or null. */
export function validateAmount(input: string): string | null {
  if (!input.trim()) return 'Amount is required';
  const value = parseAmount(input);
  if (value === null) return 'Enter a valid amount with at most 2 decimal places';
  if (value < 0.01) return 'Amount must be at least 0.01';
  if (value > ACCOUNT_LIMITS.maxTransactionAmount)
    return `Amount cannot exceed ${ACCOUNT_LIMITS.maxTransactionAmount.toLocaleString('en-IN')}`;
  return null;
}

/** Validates the optional initial deposit for a new account. */
export function validateInitialDeposit(input: string, accountType: AccountType): string | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return accountType === 'FIXED_DEPOSIT'
      ? `A fixed deposit needs an initial deposit of at least ${ACCOUNT_LIMITS.fixedDepositMinimum.toLocaleString('en-IN')}`
      : null;
  }
  const value = parseAmount(trimmed);
  if (value === null) return 'Enter a valid amount with at most 2 decimal places';
  if (value > ACCOUNT_LIMITS.maxTransactionAmount)
    return `Initial deposit cannot exceed ${ACCOUNT_LIMITS.maxTransactionAmount.toLocaleString('en-IN')}`;
  if (accountType === 'FIXED_DEPOSIT' && value < ACCOUNT_LIMITS.fixedDepositMinimum)
    return `A fixed deposit needs an initial deposit of at least ${ACCOUNT_LIMITS.fixedDepositMinimum.toLocaleString('en-IN')}`;
  return null;
}
