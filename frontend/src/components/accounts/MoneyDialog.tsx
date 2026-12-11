import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FiArrowDownLeft, FiArrowUpRight } from 'react-icons/fi';
import type { ApiError } from '../../services/api';
import { ACCOUNT_LIMITS } from '../../types/account';
import { formatCurrency } from '../../utils/format';
import { parseAmount, validateAmount } from '../../utils/money';

export type MoneyOperation = 'deposit' | 'withdraw';

interface MoneyDialogProps {
  operation: MoneyOperation;
  accountNumber: string;
  balance: number;
  busy: boolean;
  serverError: ApiError | null;
  onSubmit: (amount: number, description: string) => void;
  onCancel: () => void;
}

/** Modal form for a deposit or withdrawal, validated with the same rules as MoneyRequest.java. */
export function MoneyDialog({ operation, accountNumber, balance, busy, serverError, onSubmit, onCancel }: MoneyDialogProps) {
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [touched, setTouched] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const isDeposit = operation === 'deposit';
  const title = isDeposit ? 'Deposit money' : 'Withdraw money';

  useEffect(() => {
    amountRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);

  let amountError = validateAmount(amount);
  const parsed = parseAmount(amount);
  if (!amountError && !isDeposit && parsed !== null && parsed > balance) {
    amountError = `Amount is more than the available balance (${formatCurrency(balance)})`;
  }
  const descriptionError =
    description.length > ACCOUNT_LIMITS.descriptionMaxLength
      ? `Description must be at most ${ACCOUNT_LIMITS.descriptionMaxLength} characters`
      : null;
  const shownAmountError = touched ? amountError ?? serverError?.fieldErrors.amount : serverError?.fieldErrors.amount;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (amountError || descriptionError || parsed === null) return;
    onSubmit(parsed, description);
  };

  return (
    <>
      <div className="modal-backdrop fade show" />
      <div className="modal fade show d-block" role="dialog" aria-modal="true" aria-labelledby="money-dialog-title">
        <div className="modal-dialog modal-dialog-centered">
          <form className="modal-content border-0 shadow" noValidate onSubmit={handleSubmit}>
            <div className="modal-header">
              <h2 className="modal-title h5 d-flex align-items-center gap-2" id="money-dialog-title">
                {isDeposit ? <FiArrowDownLeft className="text-success" aria-hidden /> : <FiArrowUpRight className="text-danger" aria-hidden />}
                {title}
              </h2>
            </div>
            <div className="modal-body">
              <div className="small text-muted mb-3">
                Account <span className="font-monospace">{accountNumber}</span> · Available balance{' '}
                <strong>{formatCurrency(balance)}</strong>
              </div>
              {serverError && !serverError.fieldErrors.amount && (
                <div className="alert alert-danger small" role="alert">
                  {serverError.message}
                </div>
              )}
              <div className="mb-3">
                <label htmlFor="money-amount" className="form-label">
                  Amount (INR) <span className="text-danger">*</span>
                </label>
                <div className="input-group has-validation">
                  <span className="input-group-text">₹</span>
                  <input
                    id="money-amount"
                    ref={amountRef}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0.00"
                    className={`form-control ${shownAmountError ? 'is-invalid' : ''}`}
                    value={amount}
                    disabled={busy}
                    onChange={(e) => setAmount(e.target.value)}
                    onBlur={() => setTouched(true)}
                    aria-invalid={shownAmountError ? true : undefined}
                    aria-describedby="money-amount-error"
                  />
                  {shownAmountError && (
                    <div className="invalid-feedback" id="money-amount-error">
                      {shownAmountError}
                    </div>
                  )}
                </div>
              </div>
              <div>
                <label htmlFor="money-description" className="form-label">
                  Description
                </label>
                <input
                  id="money-description"
                  type="text"
                  className={`form-control ${descriptionError ? 'is-invalid' : ''}`}
                  maxLength={ACCOUNT_LIMITS.descriptionMaxLength + 10}
                  placeholder={isDeposit ? 'e.g. Cash deposit at branch' : 'e.g. ATM withdrawal'}
                  value={description}
                  disabled={busy}
                  onChange={(e) => setDescription(e.target.value)}
                />
                {descriptionError ? (
                  <div className="invalid-feedback">{descriptionError}</div>
                ) : (
                  <div className="form-text">Optional, shown in the account history.</div>
                )}
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-outline-secondary" onClick={onCancel} disabled={busy}>
                Cancel
              </button>
              <button type="submit" className={`btn ${isDeposit ? 'btn-success' : 'btn-danger'}`} disabled={busy}>
                {busy && <span className="spinner-border spinner-border-sm me-2" aria-hidden />}
                {isDeposit ? 'Deposit' : 'Withdraw'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
