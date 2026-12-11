import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { FiArrowRight, FiSend } from 'react-icons/fi';
import { PageHeader } from '../components/common/PageHeader';
import { ErrorAlert } from '../components/common/ErrorAlert';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { useCustomerNames } from '../hooks/useAccounts';
import { useAsyncData } from '../hooks/useAsyncData';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useIdempotencyKey } from '../hooks/useIdempotencyKey';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError } from '../services/api';
import { accountService } from '../services/accountService';
import { transactionService } from '../services/transactionService';
import { accountTypeLabel, type AccountResponse } from '../types/account';
import { TRANSACTION_LIMITS } from '../types/transaction';
import { formatCurrency } from '../utils/format';
import { parseAmount, validateAmount } from '../utils/money';

export default function NewTransfer() {
  useDocumentTitle('New transfer');
  const navigate = useNavigate();
  const toast = useToast();
  const { canWrite, markReadOnly } = useAuth();
  const [searchParams] = useSearchParams();
  const idem = useIdempotencyKey();

  const accounts = useAsyncData(async () => (await accountService.list({ page: 0, size: 1000, sort: 'id,asc', status: 'ACTIVE' })).content, 'transfer-accounts');
  const { names } = useCustomerNames();

  const [sourceId, setSourceId] = useState<number | ''>(Number(searchParams.get('sourceAccountId')) || '');
  const [targetId, setTargetId] = useState<number | ''>('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const all = useMemo(() => accounts.data ?? [], [accounts.data]);
  // Fixed deposits allow no withdrawals, so they cannot be a transfer source
  const sources = all.filter((a) => a.accountType !== 'FIXED_DEPOSIT');
  const targets = all.filter((a) => a.id !== sourceId);
  const source = all.find((a) => a.id === sourceId);
  const target = all.find((a) => a.id === targetId);
  const label = (a: AccountResponse) =>
    `${a.accountNumber} · ${names.get(a.customerId) ?? `Customer #${a.customerId}`} · ${accountTypeLabel(a.accountType)}`;

  const parsed = parseAmount(amount);
  let amountError = validateAmount(amount);
  if (!amountError && source && parsed !== null && parsed > source.balance) {
    amountError = `Amount is more than the available balance (${formatCurrency(source.balance)})`;
  }
  const errors = {
    source: !sourceId ? 'Select the account to send from' : null,
    target: !targetId ? 'Select the account to send to' : targetId === sourceId ? 'Choose a different account' : null,
    amount: amountError,
    description:
      description.length > TRANSACTION_LIMITS.descriptionMaxLength
        ? `Description must be at most ${TRANSACTION_LIMITS.descriptionMaxLength} characters`
        : null,
  };
  const invalid = Object.values(errors).some(Boolean);

  const edit = <T,>(setter: (v: T) => void) => (value: T) => {
    setter(value);
    idem.reset(); // a changed form is a new action and needs a new Idempotency-Key
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (invalid || !sourceId || !targetId || parsed === null) return;
    setSubmitting(true);
    setError(null);
    try {
      const txn = await transactionService.transfer(
        { sourceAccountId: sourceId, targetAccountId: targetId, amount: parsed, description },
        idem.key(),
      );
      idem.settle();
      toast.success(`Transferred ${formatCurrency(txn.amount)} to ${txn.targetAccountNumber}.`);
      navigate(`/transactions/${txn.id}`);
    } catch (e) {
      idem.settle(e);
      const err = e instanceof ApiError ? e : new ApiError(-1, 'The transfer failed');
      if (err.status === 403) markReadOnly();
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const disabled = !canWrite || submitting;
  const fieldClass = (msg: string | null) => `form-select ${submitted && msg ? 'is-invalid' : ''}`;

  return (
    <>
      <PageHeader
        title="New transfer"
        subtitle="Move money between two active accounts."
        breadcrumbs={[{ label: 'Dashboard', to: '/' }, { label: 'Transactions', to: '/transactions' }, { label: 'Transfer' }]}
      />
      <div className="card form-card">
        <div className="card-body p-4">
          {!canWrite && <ErrorAlert title="Read-only access" error="Your account can view transactions but cannot move money." />}
          {accounts.error && <ErrorAlert title="Could not load accounts" error={accounts.error} onRetry={accounts.reload} />}
          {error && (
            <div className="alert alert-danger" role="alert">
              <div className="fw-semibold">Transfer not completed</div>
              <div>{error.message}</div>
              {error.transactionId && (
                <Link to={`/transactions/${error.transactionId}`} className="alert-link small">
                  View transaction record
                </Link>
              )}
            </div>
          )}

          {accounts.loading ? (
            <LoadingSpinner label="Loading accounts..." />
          ) : (
            <form noValidate onSubmit={handleSubmit} aria-label="Transfer form">
              <div className="row g-3 align-items-start">
                <div className="col-lg-5">
                  <label htmlFor="sourceAccount" className="form-label">
                    From account <span className="text-danger">*</span>
                  </label>
                  <select
                    id="sourceAccount"
                    className={fieldClass(errors.source)}
                    value={sourceId}
                    disabled={disabled}
                    onChange={(e) => {
                      const id = e.target.value ? Number(e.target.value) : '';
                      edit(setSourceId)(id);
                      if (id === targetId) setTargetId('');
                    }}
                  >
                    <option value="">Select account...</option>
                    {sources.map((a) => (
                      <option key={a.id} value={a.id}>
                        {label(a)}
                      </option>
                    ))}
                  </select>
                  {submitted && errors.source && <div className="invalid-feedback">{errors.source}</div>}
                  {source && <div className="form-text">Available: {formatCurrency(source.balance)}</div>}
                </div>
                <div className="col-lg-2 text-center d-none d-lg-block pt-4">
                  <FiArrowRight size={28} className="text-muted mt-2" aria-hidden />
                </div>
                <div className="col-lg-5">
                  <label htmlFor="targetAccount" className="form-label">
                    To account <span className="text-danger">*</span>
                  </label>
                  <select
                    id="targetAccount"
                    className={fieldClass(errors.target)}
                    value={targetId}
                    disabled={disabled}
                    onChange={(e) => edit(setTargetId)(e.target.value ? Number(e.target.value) : '')}
                  >
                    <option value="">Select account...</option>
                    {targets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {label(a)}
                      </option>
                    ))}
                  </select>
                  {submitted && errors.target && <div className="invalid-feedback">{errors.target}</div>}
                  {target && <div className="form-text">Owner: {names.get(target.customerId) ?? `Customer #${target.customerId}`}</div>}
                </div>
              </div>

              <div className="row g-3 mt-1">
                <div className="col-md-5">
                  <label htmlFor="transferAmount" className="form-label">
                    Amount (INR) <span className="text-danger">*</span>
                  </label>
                  <div className="input-group has-validation">
                    <span className="input-group-text">₹</span>
                    <input
                      id="transferAmount"
                      type="text"
                      inputMode="decimal"
                      placeholder="0.00"
                      className={`form-control ${submitted && errors.amount ? 'is-invalid' : ''}`}
                      value={amount}
                      disabled={disabled}
                      onChange={(e) => edit(setAmount)(e.target.value)}
                    />
                    {submitted && errors.amount && <div className="invalid-feedback">{errors.amount}</div>}
                  </div>
                </div>
                <div className="col-md-7">
                  <label htmlFor="transferDescription" className="form-label">
                    Description
                  </label>
                  <input
                    id="transferDescription"
                    type="text"
                    className={`form-control ${errors.description ? 'is-invalid' : ''}`}
                    placeholder="Optional, e.g. Rent December"
                    value={description}
                    disabled={disabled}
                    onChange={(e) => edit(setDescription)(e.target.value)}
                  />
                  {errors.description && <div className="invalid-feedback">{errors.description}</div>}
                </div>
              </div>

              <div className="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
                <Link to="/transactions" className="btn btn-outline-secondary">
                  Cancel
                </Link>
                <button type="submit" className="btn btn-navy d-flex align-items-center gap-2" disabled={disabled}>
                  {submitting ? <span className="spinner-border spinner-border-sm" aria-hidden /> : <FiSend aria-hidden />}
                  {submitting ? 'Sending...' : 'Transfer'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
