import { Link } from 'react-router-dom';
import { FiPlus } from 'react-icons/fi';
import { useCustomerAccounts } from '../../hooks/useAccounts';
import { accountTypeLabel } from '../../types/account';
import { formatCurrency } from '../../utils/format';
import { DataSourceBadge } from '../common/DataSourceBadge';
import { EmptyState } from '../common/EmptyState';
import { ErrorAlert } from '../common/ErrorAlert';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { StatusBadge } from '../common/StatusBadge';

interface CustomerAccountsProps {
  customerId: number;
  customerActive: boolean;
  canWrite: boolean;
}

/** Accounts owned by one customer (Account Service), shown on the customer details page. */
export function CustomerAccounts({ customerId, customerActive, canWrite }: CustomerAccountsProps) {
  const { accounts, loading, error, reload } = useCustomerAccounts(customerId);
  const total = accounts.filter((a) => a.status !== 'CLOSED').reduce((sum, a) => sum + a.balance, 0);

  return (
    <div className="card mt-3">
      <div className="card-header d-flex flex-wrap gap-2 justify-content-between align-items-center">
        <h2 className="h6 mb-0 fw-semibold">Accounts</h2>
        <div className="d-flex align-items-center gap-2">
          <DataSourceBadge source="live" />
          {canWrite && customerActive && (
            <Link
              to={`/accounts/new?customerId=${customerId}`}
              className="btn btn-sm btn-navy d-flex align-items-center gap-1"
            >
              <FiPlus aria-hidden /> Open account
            </Link>
          )}
        </div>
      </div>
      {loading ? (
        <LoadingSpinner label="Loading accounts..." />
      ) : error ? (
        <div className="p-3">
          <ErrorAlert error={error} title="Could not load accounts" onRetry={reload} />
        </div>
      ) : accounts.length === 0 ? (
        <EmptyState
          title="No accounts yet"
          message={customerActive ? 'Open the first account for this customer.' : 'Only ACTIVE customers can open accounts.'}
        />
      ) : (
        <>
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0 data-table">
              <thead>
                <tr>
                  <th scope="col">Account number</th>
                  <th scope="col">Type</th>
                  <th scope="col" className="text-end">
                    Balance
                  </th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <Link to={`/accounts/${a.id}`} className="font-monospace fw-semibold">
                        {a.accountNumber}
                      </Link>
                    </td>
                    <td>{accountTypeLabel(a.accountType)}</td>
                    <td className="text-end fw-semibold">{formatCurrency(a.balance)}</td>
                    <td>
                      <StatusBadge status={a.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card-footer bg-white small text-muted">
            Total balance (open accounts): <strong className="text-navy">{formatCurrency(total)}</strong>
          </div>
        </>
      )}
    </div>
  );
}
