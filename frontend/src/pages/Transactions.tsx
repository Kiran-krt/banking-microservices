import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FiEye, FiRepeat, FiSend } from 'react-icons/fi';
import { PageHeader } from '../components/common/PageHeader';
import { ErrorAlert } from '../components/common/ErrorAlert';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { EmptyState } from '../components/common/EmptyState';
import { Pagination } from '../components/common/Pagination';
import { StatusBadge } from '../components/common/StatusBadge';
import { DataSourceBadge } from '../components/common/DataSourceBadge';
import { useTransactions } from '../hooks/useTransactions';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useAuth } from '../context/AuthContext';
import {
  TRANSACTION_STATUSES,
  TRANSACTION_TYPES,
  transactionStatusLabel,
  transactionTypeLabel,
  type TransactionStatus,
  type TransactionType,
} from '../types/transaction';
import { formatCurrency, formatDateTime } from '../utils/format';

const PAGE_SIZES = [10, 20, 50];

export default function Transactions() {
  useDocumentTitle('Transactions');
  const { canWrite } = useAuth();
  const [searchParams] = useSearchParams();
  const accountId = Number(searchParams.get('accountId')) || null;
  const [type, setType] = useState<TransactionType | ''>('');
  const [status, setStatus] = useState<TransactionStatus | ''>('');
  const [size, setSize] = useState(10);
  const [page, setPage] = useState(0);

  const { transactions, totalElements, totalPages, loading, error, reload } = useTransactions({
    page,
    size,
    sort: 'id,desc',
    accountId,
    type: type || null,
    status: status || null,
  });

  const filtered = Boolean(type || status || accountId);

  return (
    <>
      <PageHeader
        title="Transactions"
        subtitle={accountId ? `Transactions of account #${accountId}` : 'Deposits, withdrawals and transfers.'}
        breadcrumbs={[{ label: 'Dashboard', to: '/' }, { label: 'Transactions' }]}
        actions={
          canWrite && (
            <Link
              to={accountId ? `/transactions/transfer?sourceAccountId=${accountId}` : '/transactions/transfer'}
              className="btn btn-navy d-flex align-items-center gap-2"
            >
              <FiSend aria-hidden /> New transfer
            </Link>
          )
        }
      />

      <div className="card">
        <div className="card-header bg-white">
          <div className="row g-2 align-items-center">
            <div className="col-6 col-lg-3">
              <select
                className="form-select"
                aria-label="Filter by type"
                value={type}
                onChange={(e) => {
                  setType(e.target.value as TransactionType | '');
                  setPage(0);
                }}
              >
                <option value="">All types</option>
                {TRANSACTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {transactionTypeLabel(t)}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6 col-lg-3">
              <select
                className="form-select"
                aria-label="Filter by status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as TransactionStatus | '');
                  setPage(0);
                }}
              >
                <option value="">All statuses</option>
                {TRANSACTION_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {transactionStatusLabel(s)}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6 col-lg-2">
              <select
                className="form-select"
                aria-label="Rows per page"
                value={size}
                onChange={(e) => {
                  setSize(Number(e.target.value));
                  setPage(0);
                }}
              >
                {PAGE_SIZES.map((s) => (
                  <option key={s} value={s}>
                    {s} per page
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6 col-lg-4 d-flex justify-content-end align-items-center gap-2">
              {accountId && (
                <Link to="/transactions" className="btn btn-sm btn-outline-secondary">
                  Show all accounts
                </Link>
              )}
              <DataSourceBadge source="live" />
            </div>
          </div>
        </div>

        <div className="card-body p-0">
          {error ? (
            <div className="p-3">
              <ErrorAlert error={error} title="Could not load transactions" onRetry={reload} />
            </div>
          ) : loading ? (
            <LoadingSpinner label="Loading transactions..." />
          ) : transactions.length === 0 ? (
            <EmptyState
              icon={<FiRepeat size={36} aria-hidden />}
              title={filtered ? 'No matching transactions' : 'No transactions yet'}
              message={filtered ? 'Try a different filter.' : 'Deposits, withdrawals and transfers will appear here.'}
            />
          ) : (
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0 data-table">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Type</th>
                    <th scope="col">From</th>
                    <th scope="col">To</th>
                    <th scope="col" className="d-none d-lg-table-cell">
                      Description
                    </th>
                    <th scope="col" className="text-end">
                      Amount
                    </th>
                    <th scope="col">Status</th>
                    <th scope="col" className="text-end">
                      <span className="visually-hidden">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((t) => (
                    <tr key={t.id}>
                      <td className="text-nowrap small">{formatDateTime(t.createdAt)}</td>
                      <td>{transactionTypeLabel(t.type)}</td>
                      <td className="font-monospace small">
                        {t.sourceAccountId ? (
                          <Link to={`/accounts/${t.sourceAccountId}`}>{t.sourceAccountNumber}</Link>
                        ) : (
                          <span className="text-muted">Cash</span>
                        )}
                      </td>
                      <td className="font-monospace small">
                        {t.targetAccountId ? (
                          <Link to={`/accounts/${t.targetAccountId}`}>{t.targetAccountNumber}</Link>
                        ) : (
                          <span className="text-muted">Cash</span>
                        )}
                      </td>
                      <td className="d-none d-lg-table-cell">{t.description ?? '-'}</td>
                      <td className="text-end fw-semibold text-nowrap">{formatCurrency(t.amount)}</td>
                      <td>
                        <StatusBadge status={t.status} />
                      </td>
                      <td className="text-end">
                        <Link
                          to={`/transactions/${t.id}`}
                          className="btn btn-sm btn-icon"
                          title="View"
                          aria-label={`View transaction ${t.reference.slice(0, 8)}`}
                        >
                          <FiEye />
                        </Link>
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
