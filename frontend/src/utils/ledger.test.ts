import { describe, expect, it } from 'vitest';
import { parseLedgerDescription } from './ledger';

describe('parseLedgerDescription', () => {
  const ref = '1d422ce2-ff7a-4bd5-bee7-1b86b5a1d162';
  it('splits the Transaction Service tag from the user text', () => {
    expect(parseLedgerDescription(`[TXN ${ref} D] Rent December`)).toEqual({ text: 'Rent December', transactionReference: ref, step: 'D' });
    expect(parseLedgerDescription(`[TXN ${ref} R]`)).toEqual({ text: '', transactionReference: ref, step: 'R' });
  });
  it('leaves other descriptions unchanged', () => {
    expect(parseLedgerDescription('Initial deposit')).toEqual({ text: 'Initial deposit' });
    expect(parseLedgerDescription('[TXN not-a-uuid D] x')).toEqual({ text: '[TXN not-a-uuid D] x' });
    expect(parseLedgerDescription(undefined)).toEqual({ text: '' });
  });
});
