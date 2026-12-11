import { Link, useParams } from 'react-router-dom';
import { FiAlertTriangle } from 'react-icons/fi';
import { PageHeader } from '../components/common/PageHeader';
import { ErrorAlert } from '../components/common/ErrorAlert';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { StatusBadge } from '../components/common/StatusBadge';
import { DataSourceBadge } from '../components/common/DataSourceBadge';
import { useTransaction } from '../hooks/useTransactions';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { transactionTypeLabel } from '../types/transaction';
import { formatCurrency, formatDateTime } from '../utils/format';

const STATUS_HELP: Record<string, string> = {
  FAILED: 'The transaction was refused. No money was moved.',
  REVERSED: 'The money left the source account but could not be credited, so it was returned to the source account.',
  NEEDS_REVIEW:
    'The result could not be confirmed. An operator must check both accounts using the reference below before anything else is done.',
  PENDING: 'The transaction is still being processed.',
};

export default function TransactionDetails() {
  useDocumentTitle('Transaction details');
  const { id } = useParams();
  const transactionId = Number(id);
  const { transaction: t, loading, error, reload } = useTransaction(Number.isFinite(transactionId) ? transactionId : null);
  const crumbs = [{ label: 'Dashboard', to: '/' }, { label: 'Transactions', to: '/transactions' }];

  if (loading && !t) return <LoadingSpinner label="Loading transaction..." />;
  if (error || !t) {
    return (
      <>
        <PageHeader title="Transaction details" breadcrumbs={[...crumbs, { label: 'Details' }]} />
        <ErrorAlert error={error ?? 'Transaction not found'} title="Could not load transaction" onRetry={error?.status === 404 ? undefined : reload} />
        <Link to="/transactions" className="btn btn-outline-secondary">
          Back to transactions
        </Link>
      </>
    );
  }

  const rows: { label: string; value: React.ReactNode }[] = [
    { label: 'Reference', value: <span className="font-monospace small">{t.reference}</span> },
    { label: 'Type', value: transactionTypeLabel(t.type) },
    {
      label: 'From',
      value: t.sourceAccountId ? (
        <Link to={`/accounts/${t.sourceAccountId}`} className="font-monospace">
          {t.sourceAccountNumber}
        </Link>
      ) : (
        'Cash deposit'
      ),
    },
    {
      label: 'To',
      value: t.targetAccountId ? (
        <Link to={`/accounts/${t.targetAccountId}`} className="font-monospace">
          {t.targetAccountNumber}
        </Link>
      ) : (
        'Cash withdrawal'
      ),
    },
    { label: 'Description', value: t.description ?? '-' },
    { label: 'Initiated by', value: t.initiatedBy },
    { label: 'Created', value: formatDateTime(t.createdAt) },
    ...(t.completedAt ? [{ label: 'Completed', value: formatDateTime(t.completedAt) }] : []),
    ...(t.failureCode ? [{ label: 'Reason code', value: <span className="font-monospace small">{t.failureCode}</span> }] : []),
  ];

  return (
    <>
      <PageHeader
        title={`${transactionTypeLabel(t.type)} ${formatCurrency(t.amount)}`}
        subtitle={`Reference ${t.reference.slice(0, 8)}`}
        breadcrumbs={[...crumbs, { label: t.reference.slice(0, 8) }]}
      />
      {t.status !== 'COMPLETED' && (
        <div className={`alert ${t.status === 'NEEDS_REVIEW' ? 'alert-danger' : 'alert-warning'} d-flex gap-2`} role="status">
          <FiAlertTriangle className="mt-1 flex-shrink-0" aria-hidden />
          <div>
            <div className="fw-semibold">{STATUS_HELP[t.status]}</div>
            {t.failureReason && <div className="small">{t.failureReason}</div>}
          </div>
        </div>
      )}
      <div className="row g-3">
        <div className="col-lg-4">
          <div className="card balance-hero h-100">
            <div className="card-body p-4">
              <div className="d-flex justify-content-between align-items-start">
                <div className="small opacity-75">Amount</div>
                <StatusBadge status={t.status} />
              </div>
              <div className="balance-amount my-2" data-testid="transaction-amount">
                {formatCurrency(t.amount)}
              </div>
              <div className="small opacity-75">
                {transactionTypeLabel(t.type)} · {t.currency}
              </div>
            </div>
          </div>
        </div>
        <div className="col-lg-8">
          <div className="card h-100">
            <div className="card-header d-flex justify-content-between align-items-center">
              <h2 className="h6 mb-0 fw-semibold">Transaction information</h2>
              <DataSourceBadge source="live" />
            </div>
            <ul className="list-group list-group-flush">
              {rows.map((r) => (
                <li key={r.label} className="list-group-item d-flex justify-content-between gap-3">
                  <span className="text-muted">{r.label}</span>
                  <span className="fw-semibold text-end text-break">{r.value}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}
