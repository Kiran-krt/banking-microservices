import { FiArrowDownLeft, FiArrowUpRight, FiRepeat } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import { transactionTypeLabel, type TransactionResponse } from '../../types/transaction';
import { formatCurrency, formatDateTime } from '../../utils/format';
import { DataSourceBadge } from '../common/DataSourceBadge';
import { EmptyState } from '../common/EmptyState';
import { StatusBadge } from '../common/StatusBadge';

const ICON = { DEPOSIT: FiArrowDownLeft, WITHDRAWAL: FiArrowUpRight, TRANSFER: FiRepeat } as const;

/** Latest transactions (GET /api/v1/transactions?size=5&sort=id,desc). */
export function RecentTransactions({ transactions }: { transactions: TransactionResponse[] }) {
  return (
    <div className="card h-100">
      <div className="card-header d-flex justify-content-between align-items-center">
        <h2 className="h6 mb-0 fw-semibold">Recent Transactions</h2>
        <div className="d-flex align-items-center gap-2">
          <DataSourceBadge source="live" />
          <Link to="/transactions" className="small">
            View all
          </Link>
        </div>
      </div>
      {transactions.length === 0 ? (
        <EmptyState title="No transactions yet" />
      ) : (
        <ul className="list-group list-group-flush">
          {transactions.map((t) => {
            const Icon = ICON[t.type];
            const accounts =
              t.type === 'TRANSFER'
                ? `${t.sourceAccountNumber} → ${t.targetAccountNumber}`
                : (t.targetAccountNumber ?? t.sourceAccountNumber);
            return (
              <li key={t.id} className="list-group-item d-flex align-items-center gap-3">
                <span className={`txn-icon ${t.type === 'WITHDRAWAL' ? 'txn-debit' : 'txn-credit'}`}>
                  <Icon aria-hidden />
                </span>
                <div className="flex-grow-1 min-w-0">
                  <Link to={`/transactions/${t.id}`} className="fw-semibold text-decoration-none">
                    {transactionTypeLabel(t.type)}
                  </Link>
                  <div className="small text-muted text-truncate">
                    <span className="font-monospace">{accounts}</span> · {formatDateTime(t.createdAt)}
                  </div>
                </div>
                <div className="text-end">
                  <div className="fw-semibold">{formatCurrency(t.amount)}</div>
                  <StatusBadge status={t.status} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
