/**
 * Transaction Service writes ledger descriptions as "[TXN <reference> D|C|R] user text"
 * (D = debit, C = credit, R = refund of a failed transfer). This splits that tag off for display.
 */
const TAG = /^\[TXN ([0-9a-f-]{36}) ([DCR])\]\s?/i;

export interface LedgerDescription {
  text: string;
  transactionReference?: string;
  step?: 'D' | 'C' | 'R';
}

export function parseLedgerDescription(description?: string | null): LedgerDescription {
  if (!description) return { text: '' };
  const match = TAG.exec(description);
  if (!match) return { text: description };
  return {
    text: description.slice(match[0].length),
    transactionReference: match[1],
    step: match[2].toUpperCase() as 'D' | 'C' | 'R',
  };
}
