import { describe, expect, it } from 'vitest';
import { parseAmount, validateAmount, validateInitialDeposit } from './money';
import { canChangeStatus } from '../types/account';

describe('money input rules (mirror MoneyRequest / OpenAccountRequest)', () => {
  it('parses amounts with commas and at most 2 decimals', () => {
    expect(parseAmount('1,250.50')).toBe(1250.5);
    expect(parseAmount(' 42 ')).toBe(42);
    expect(parseAmount('10.555')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('1e5')).toBeNull();
  });

  it('validates deposit / withdraw amounts', () => {
    expect(validateAmount('')).toBe('Amount is required');
    expect(validateAmount('0')).toBe('Amount must be at least 0.01');
    expect(validateAmount('0.001')).toMatch(/2 decimal/);
    expect(validateAmount('1000000.01')).toMatch(/cannot exceed/);
    expect(validateAmount('1000000')).toBeNull();
    expect(validateAmount('0.01')).toBeNull();
  });

  it('validates the initial deposit, with the fixed-deposit minimum', () => {
    expect(validateInitialDeposit('', 'SAVINGS')).toBeNull();
    expect(validateInitialDeposit('0', 'CURRENT')).toBeNull();
    expect(validateInitialDeposit('', 'FIXED_DEPOSIT')).toMatch(/at least 1,000/);
    expect(validateInitialDeposit('999.99', 'FIXED_DEPOSIT')).toMatch(/at least 1,000/);
    expect(validateInitialDeposit('1000', 'FIXED_DEPOSIT')).toBeNull();
    expect(validateInitialDeposit('2000000', 'SAVINGS')).toMatch(/cannot exceed/);
  });

  it('allows only the status changes the backend allows', () => {
    expect(canChangeStatus('ACTIVE', 'FROZEN')).toBe(true);
    expect(canChangeStatus('ACTIVE', 'CLOSED')).toBe(true);
    expect(canChangeStatus('FROZEN', 'ACTIVE')).toBe(true);
    expect(canChangeStatus('FROZEN', 'CLOSED')).toBe(true);
    expect(canChangeStatus('ACTIVE', 'ACTIVE')).toBe(false);
    expect(canChangeStatus('CLOSED', 'ACTIVE')).toBe(false);
    expect(canChangeStatus('CLOSED', 'FROZEN')).toBe(false);
  });
});
