import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ApiError } from '../../services/api';
import { ACCOUNT_LIMITS, type AccountStatus } from '../../types/account';

interface StatusDialogProps {
  target: AccountStatus;
  accountNumber: string;
  busy: boolean;
  serverError: ApiError | null;
  onSubmit: (reason: string) => void;
  onCancel: () => void;
}

const TEXT: Record<AccountStatus, { title: string; message: string; button: string; variant: string }> = {
  FROZEN: {
    title: 'Freeze account',
    message: 'Deposits and withdrawals will be blocked until the account is unfrozen.',
    button: 'Freeze account',
    variant: 'btn-warning',
  },
  ACTIVE: {
    title: 'Unfreeze account',
    message: 'The account will accept deposits and withdrawals again.',
    button: 'Unfreeze account',
    variant: 'btn-navy',
  },
  CLOSED: {
    title: 'Close account',
    message: 'Closing is permanent: a closed account cannot be reopened. The balance must be zero.',
    button: 'Close account',
    variant: 'btn-danger',
  },
};

/** Confirmation with an optional reason, for PATCH /api/v1/accounts/{id}/status. */
export function StatusDialog({ target, accountNumber, busy, serverError, onSubmit, onCancel }: StatusDialogProps) {
  const [reason, setReason] = useState('');
  const cancelRef = useRef<HTMLButtonElement>(null);
  const text = TEXT[target];
  const reasonError =
    reason.length > ACCOUNT_LIMITS.descriptionMaxLength
      ? `Reason must be at most ${ACCOUNT_LIMITS.descriptionMaxLength} characters`
      : null;

  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!reasonError) onSubmit(reason);
  };

  return (
    <>
      <div className="modal-backdrop fade show" />
      <div className="modal fade show d-block" role="dialog" aria-modal="true" aria-labelledby="status-dialog-title">
        <div className="modal-dialog modal-dialog-centered">
          <form className="modal-content border-0 shadow" noValidate onSubmit={handleSubmit}>
            <div className="modal-header">
              <h2 className="modal-title h5" id="status-dialog-title">
                {text.title}
              </h2>
            </div>
            <div className="modal-body">
              <p className="mb-3">
                Account <span className="font-monospace">{accountNumber}</span>: {text.message}
              </p>
              {serverError && (
                <div className="alert alert-danger small" role="alert">
                  {serverError.message}
                </div>
              )}
              <label htmlFor="status-reason" className="form-label">
                Reason
              </label>
              <input
                id="status-reason"
                type="text"
                className={`form-control ${reasonError ? 'is-invalid' : ''}`}
                placeholder="Optional, e.g. KYC review"
                value={reason}
                disabled={busy}
                onChange={(e) => setReason(e.target.value)}
              />
              {reasonError && <div className="invalid-feedback">{reasonError}</div>}
            </div>
            <div className="modal-footer">
              <button type="button" ref={cancelRef} className="btn btn-outline-secondary" onClick={onCancel} disabled={busy}>
                Cancel
              </button>
              <button type="submit" className={`btn ${text.variant}`} disabled={busy}>
                {busy && <span className="spinner-border spinner-border-sm me-2" aria-hidden />}
                {text.button}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
