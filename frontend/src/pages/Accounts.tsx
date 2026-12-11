import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FiCreditCard, FiEye, FiPlus } from 'react-icons/fi';
import { PageHeader } from '../components/common/PageHeader';
import { ErrorAlert } from '../components/common/ErrorAlert';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { EmptyState } from '../components/common/EmptyState';
import { Pagination } from '../components/common/Pagination';
import { StatusBadge } from '../components/common/StatusBadge';
import { DataSourceBadge } from '../components/common/DataSourceBadge';
import { useAccounts, useCustomerNames } from '../hooks/useAccounts';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useAuth } from '../context/AuthContext';
import { ACCOUNT_STATUSES, accountTypeLabel, type AccountStatus } from '../types/account';
import { formatCurrency, formatDate } from '../utils/format';

const SORT_OPTIONS = [
  { value: 'id,desc', label: 'Newest first' },
  { value: 'id,asc', label: 'Oldest first' },
  { value: 'balance,desc', label: 'Highest balance' },
  { value: 'balance,asc', label: 'Lowest balance' },
];
const PAGE_SIZES = [10, 20, 50];

export default function Accounts() {
  useDocumentTitle('Accounts');
  const navigate = useNavigate();
  const { canWrite } = useAuth();
  const [status, setStatus] = useState<AccountStatus | ''>('');
  const [customerId, setCustomerId] = useState<number | ''>('');
  const [sort, setSort] = useState('id,desc');
  const [size, setSize] = useState(10);
  const [page, setPage] = useState(0);

  const { accounts, totalElements, totalPages, loading, error, reload } = useAccounts({
    page,
    size,
    sort,
    status: status || null,
    customerId: customerId || null,
  });
  const { customers, names } = useCustomerNames();

  const reset = <T,>(setter: (v: T) => void) => (value: T) => {
    setter(value);
    setPage(0);
  };

  return (
    <>
      <PageHeader
        title="Accounts"
        subtitle="Bank accounts, balances and their status."
        breadcrumbs={[{ label: 'Dashboard', to: '/' }, { label: 'Accounts' }]}
        actions={
          canWrite && (
            <Link to="/accounts/new" className="btn btn-navy d-flex align-items-center gap-2">
              <FiPlus aria-hidden /> Open account
            </Link>
          )
        }
      />

      <div className="card">
        <div className="card-header bg-white">
          <div className="row g-2 align-items-center">
            <div className="col-lg-4">
              <select
                className="form-select"
                aria-label="Filter by customer"
                value={customerId}
                onChange={(e) => reset(setCustomerId)(e.target.value ? Number(e.target.value) : '')}
              >
                <option value="">All customers</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {names.get(c.id)} (#{c.id})
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6 col-lg-2">
              <select
                className="form-select"
                aria-label="Filter by status"
                value={status}
                onChange={(e) => reset(setStatus)(e.target.value as AccountStatus | '')}
              >
                <option value="">All statuses</option>
                {ACCOUNT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.charAt(0) + s.slice(1).toLowerCase()}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6 col-lg-2">
              <select className="form-select" aria-label="Sort accounts" value={sort} onChange={(e) => reset(setSort)(e.target.value)}>
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6 col-lg-1">
              <select
                className="form-select"
                aria-label="Rows per page"
                value={size}
                onChange={(e) => reset(setSize)(Number(e.target.value))}
              >
                {PAGE_SIZES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6 col-lg-3 d-flex justify-content-end">
              <DataSourceBadge source="live" />
            </div>
          </div>
        </div>

        <div className="card-body p-0">
          {error ? (
            <div className="p-3">
              <ErrorAlert error={error} title="Could not load accounts" onRetry={reload} />
            </div>
          ) : loading ? (
            <LoadingSpinner label="Loading accounts..." />
          ) : accounts.length === 0 ? (
            <EmptyState
              icon={<FiCreditCard size={36} aria-hidden />}
              title={status || customerId ? 'No matching accounts' : 'No accounts yet'}
              message={status || customerId ? 'Try a different filter.' : 'Opened accounts will be listed here.'}
              action={
                canWrite &&
                !status &&
                !customerId && (
                  <Link to="/accounts/new" className="btn btn-navy btn-sm">
                    Open the first account
                  </Link>
                )
              }
            />
          ) : (
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0 data-table">
                <thead>
                  <tr>
                    <th scope="col">Account number</th>
                    <th scope="col">Customer</th>
                    <th scope="col" className="d-none d-md-table-cell">
                      Type
                    </th>
                    <th scope="col" className="text-end">
                      Balance
                    </th>
                    <th scope="col">Status</th>
                    <th scope="col" className="d-none d-lg-table-cell">
                      Opened
                    </th>
                    <th scope="col" className="text-end">
                      Actions
                    </th>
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
                      <td>
                        <Link to={`/customers/${a.customerId}`}>{names.get(a.customerId) ?? `Customer #${a.customerId}`}</Link>
                      </td>
                      <td className="d-none d-md-table-cell">{accountTypeLabel(a.accountType)}</td>
                      <td className="text-end fw-semibold">{formatCurrency(a.balance)}</td>
                      <td>
                        <StatusBadge status={a.status} />
                      </td>
                      <td className="d-none d-lg-table-cell">{formatDate(a.createdAt)}</td>
                      <td className="text-end">
                        <button
                          type="button"
                          className="btn btn-sm btn-icon"
                          title="View"
                          aria-label={`View account ${a.accountNumber}`}
                          onClick={() => navigate(`/accounts/${a.id}`)}
                        >
                          <FiEye />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {!error && !loading && (
          <div className="card-footer bg-white">
            <Pagination page={page} totalPages={totalPages} totalElements={totalElements} size={size} onPageChange={setPage} />
          </div>
        )}
      </div>
    </>
  );
}
