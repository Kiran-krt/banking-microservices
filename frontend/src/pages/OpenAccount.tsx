import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { FiSave } from 'react-icons/fi';
import { PageHeader } from '../components/common/PageHeader';
import { ErrorAlert } from '../components/common/ErrorAlert';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { useCustomerNames } from '../hooks/useAccounts';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError } from '../services/api';
import { accountService } from '../services/accountService';
import { ACCOUNT_LIMITS, ACCOUNT_TYPES, accountTypeLabel, type AccountType } from '../types/account';
import { fullName } from '../utils/format';
import { parseAmount, validateInitialDeposit } from '../utils/money';

const TYPE_HELP: Record<AccountType, string> = {
  SAVINGS: 'Everyday savings account. Deposits and withdrawals allowed.',
  CURRENT: 'Business / high-volume account. Deposits and withdrawals allowed.',
  FIXED_DEPOSIT: `Minimum ₹${ACCOUNT_LIMITS.fixedDepositMinimum.toLocaleString('en-IN')} at opening. No withdrawals.`,
};

export default function OpenAccount() {
  useDocumentTitle('Open account');
  const navigate = useNavigate();
  const toast = useToast();
  const { canWrite, markReadOnly } = useAuth();
  const [searchParams] = useSearchParams();
  const presetCustomer = Number(searchParams.get('customerId')) || '';

  const { customers, loading: customersLoading, error: customersError } = useCustomerNames();
  const [customerId, setCustomerId] = useState<number | ''>(presetCustomer);
  const [accountType, setAccountType] = useState<AccountType>('SAVINGS');
  const [deposit, setDeposit] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const selected = customers.find((c) => c.id === customerId);
  const customerError = !customerId
    ? 'Select a customer'
    : selected && selected.status !== 'ACTIVE'
      ? `This customer is ${selected.status}; only ACTIVE customers can open accounts`
      : null;
  const depositError = validateInitialDeposit(deposit, accountType);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (customerError || depositError || !customerId) return;
    setSubmitting(true);
    setError(null);
    try {
      const amount = deposit.trim() ? parseAmount(deposit) : null;
      const account = await accountService.open({ customerId, accountType, initialDeposit: amount });
      toast.success(`Account ${account.accountNumber} was opened.`);
      navigate(`/accounts/${account.id}`);
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(-1, 'Could not open the account');
      if (err.status === 403) markReadOnly();
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const disabled = !canWrite || submitting;

  return (
    <>
      <PageHeader
        title="Open account"
        subtitle="Open a new bank account for an existing ACTIVE customer."
        breadcrumbs={[{ label: 'Dashboard', to: '/' }, { label: 'Accounts', to: '/accounts' }, { label: 'Open' }]}
      />
      <div className="card form-card">
        <div className="card-body p-4">
          {!canWrite && <ErrorAlert title="Read-only access" error="Your account can view accounts but cannot open them." />}
          {customersError && <ErrorAlert title="Could not load customers" error={customersError} />}
          {error && <ErrorAlert title="Account was not opened" error={error} />}

          {customersLoading ? (
            <LoadingSpinner label="Loading customers..." />
          ) : (
            <form noValidate onSubmit={handleSubmit} aria-label="Open account form">
              <div className="mb-4">
                <label htmlFor="customerId" className="form-label">
                  Customer <span className="text-danger">*</span>
                </label>
                <select
                  id="customerId"
                  className={`form-select ${submitted && customerError ? 'is-invalid' : ''}`}
                  value={customerId}
                  disabled={disabled}
                  onChange={(e) => setCustomerId(e.target.value ? Number(e.target.value) : '')}
                >
                  <option value="">Select a customer...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id} disabled={c.status !== 'ACTIVE'}>
                      {fullName(c)} (#{c.id}){c.status !== 'ACTIVE' ? ` - ${c.status}` : ''}
                    </option>
                  ))}
                </select>
                {(submitted || (selected && selected.status !== 'ACTIVE')) && customerError && (
                  <div className="invalid-feedback d-block">{customerError}</div>
                )}
                {selected && <div className="form-text">{selected.email}</div>}
              </div>

              <fieldset className="mb-4">
                <legend className="form-label fs-6">
                  Account type <span className="text-danger">*</span>
                </legend>
                <div className="row g-2">
                  {ACCOUNT_TYPES.map((type) => (
                    <div className="col-md-4" key={type}>
                      <label className={`account-type-option d-block ${accountType === type ? 'selected' : ''}`}>
                        <input
                          type="radio"
                          name="accountType"
                          className="form-check-input me-2"
                          value={type}
                          checked={accountType === type}
                          disabled={disabled}
                          onChange={() => setAccountType(type)}
                        />
                        <span className="fw-semibold">{accountTypeLabel(type)}</span>
                        <div className="small text-muted mt-1">{TYPE_HELP[type]}</div>
                      </label>
                    </div>
                  ))}
                </div>
              </fieldset>

              <div className="mb-2" style={{ maxWidth: 320 }}>
                <label htmlFor="initialDeposit" className="form-label">
                  Initial deposit (INR){accountType === 'FIXED_DEPOSIT' && <span className="text-danger"> *</span>}
                </label>
                <div className="input-group has-validation">
                  <span className="input-group-text">₹</span>
                  <input
                    id="initialDeposit"
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    className={`form-control ${submitted && depositError ? 'is-invalid' : ''}`}
                    value={deposit}
                    disabled={disabled}
                    onChange={(e) => setDeposit(e.target.value)}
                  />
                  {submitted && depositError && <div className="invalid-feedback">{depositError}</div>}
                </div>
                <div className="form-text">
                  Maximum ₹{ACCOUNT_LIMITS.maxTransactionAmount.toLocaleString('en-IN')} per transaction.
                </div>
              </div>

              <div className="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
                <Link to={presetCustomer ? `/customers/${presetCustomer}` : '/accounts'} className="btn btn-outline-secondary">
                  Cancel
                </Link>
                <button type="submit" className="btn btn-navy d-flex align-items-center gap-2" disabled={disabled}>
                  {submitting ? <span className="spinner-border spinner-border-sm" aria-hidden /> : <FiSave aria-hidden />}
                  {submitting ? 'Opening...' : 'Open account'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
