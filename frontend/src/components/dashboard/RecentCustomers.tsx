import { Link } from 'react-router-dom';
import type { CustomerResponse } from '../../types/customer';
import { formatDateTime, fullName, initials } from '../../utils/format';
import { DataSourceBadge } from '../common/DataSourceBadge';
import { EmptyState } from '../common/EmptyState';
import { StatusBadge } from '../common/StatusBadge';

export function RecentCustomers({ customers }: { customers: CustomerResponse[] }) {
  return (
    <div className="card h-100">
      <div className="card-header d-flex justify-content-between align-items-center">
        <h2 className="h6 mb-0 fw-semibold">Recent Customers</h2>
        <div className="d-flex align-items-center gap-2">
          <DataSourceBadge source="live" />
          <Link to="/customers" className="small">
            View all
          </Link>
        </div>
      </div>
      {customers.length === 0 ? (
        <EmptyState title="No customers yet" message="Newly registered customers will appear here." />
      ) : (
        <ul className="list-group list-group-flush">
          {customers.map((c) => (
            <li key={c.id} className="list-group-item d-flex align-items-center gap-3">
              <span className="avatar-circle">{initials(c)}</span>
              <div className="flex-grow-1 min-w-0">
                <Link to={`/customers/${c.id}`} className="fw-semibold text-truncate d-block">
                  {fullName(c)}
                </Link>
                <div className="small text-muted text-truncate">{c.email}</div>
              </div>
              <div className="text-end">
                <StatusBadge status={c.status} />
                <div className="small text-muted mt-1">{formatDateTime(c.createdAt)}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
