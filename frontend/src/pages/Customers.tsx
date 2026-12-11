import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FiEdit2, FiEye, FiInfo, FiPlus, FiSearch, FiTrash2, FiUsers, FiX } from 'react-icons/fi';
import { PageHeader } from '../components/common/PageHeader';
import { ErrorAlert } from '../components/common/ErrorAlert';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { EmptyState } from '../components/common/EmptyState';
import { Pagination } from '../components/common/Pagination';
import { StatusBadge } from '../components/common/StatusBadge';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { DataSourceBadge } from '../components/common/DataSourceBadge';
import { useCustomers, type CustomerQuery } from '../hooks/useCustomers';
import { useDebounce } from '../hooks/useDebounce';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError } from '../services/api';
import { customerService, MAX_FETCH_SIZE } from '../services/customerService';
import { CUSTOMER_STATUSES, type CustomerResponse, type CustomerStatus } from '../types/customer';
import { formatDate, fullName, initials } from '../utils/format';

const SORT_OPTIONS = [
  { value: 'createdAt,desc', label: 'Newest first' },
  { value: 'createdAt,asc', label: 'Oldest first' },
  { value: 'lastName,asc', label: 'Last name A-Z' },
  { value: 'lastName,desc', label: 'Last name Z-A' },
  { value: 'id,asc', label: 'Customer ID' },
];
const PAGE_SIZES = [10, 20, 50];

export default function Customers() {
  useDocumentTitle('Customers');
  const navigate = useNavigate();
  const toast = useToast();
  const { canWrite, markReadOnly } = useAuth();

  const [searchInput, setSearchInput] = useState('');
  const search = useDebounce(searchInput, 300);
  const [status, setStatus] = useState<CustomerStatus | 'ALL'>('ALL');
  const [sort, setSort] = useState('createdAt,desc');
  const [size, setSize] = useState(10);
  const [page, setPage] = useState(0);
  const [toDelete, setToDelete] = useState<CustomerResponse | null>(null);
  const [deleting, setDeleting] = useState(false);

  const query: CustomerQuery = { page, size, sort, search, status };
  const { customers, totalElements, totalPages, loading, error, filteredLocally, truncated, reload } =
    useCustomers(query);

  const resetPage = useCallback(<T,>(setter: (v: T) => void) => (value: T) => {
    setter(value);
    setPage(0);
  }, []);

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await customerService.remove(toDelete.id);
      toast.success(`Customer ${fullName(toDelete)} was deleted.`);
      setToDelete(null);
      if (customers.length === 1 && page > 0) setPage(page - 1);
      else reload();
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(-1, 'Delete failed');
      if (err.status === 403) markReadOnly();
      if (err.status === 404) reload();
      toast.error(err.message);
      setToDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const filtersActive = searchInput !== '' || status !== 'ALL';

  return (
    <>
      <PageHeader
        title="Customers"
        subtitle="Search, view and manage bank customers."
        breadcrumbs={[{ label: 'Dashboard', to: '/' }, { label: 'Customers' }]}
        actions={
          canWrite && (
            <Link to="/customers/new" className="btn btn-navy d-flex align-items-center gap-2">
              <FiPlus aria-hidden /> Add customer
            </Link>
          )
        }
      />

      <div className="card">
        <div className="card-header bg-white">
          <div className="row g-2 align-items-center">
            <div className="col-lg-5">
              <div className="input-group">
                <span className="input-group-text bg-white">
                  <FiSearch aria-hidden />
                </span>
                <input
                  type="search"
                  className="form-control"
                  placeholder="Search by name, email, phone or ID"
                  aria-label="Search customers"
                  value={searchInput}
                  onChange={(e) => resetPage(setSearchInput)(e.target.value)}
                />
              </div>
            </div>
            <div className="col-6 col-lg-2">
              <select
                className="form-select"
                aria-label="Filter by status"
                value={status}
                onChange={(e) => resetPage(setStatus)(e.target.value as CustomerStatus | 'ALL')}
              >
                <option value="ALL">All statuses</option>
                {CUSTOMER_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.charAt(0) + s.slice(1).toLowerCase()}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6 col-lg-2">
              <select
                className="form-select"
                aria-label="Sort customers"
                value={sort}
                onChange={(e) => resetPage(setSort)(e.target.value)}
              >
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
                onChange={(e) => resetPage(setSize)(Number(e.target.value))}
              >
                {PAGE_SIZES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6 col-lg-2 d-flex justify-content-end align-items-center gap-2">
              {filtersActive && (
                <button
                  type="button"
                  className="btn btn-sm btn-link text-decoration-none d-flex align-items-center gap-1"
                  onClick={() => {
                    setSearchInput('');
                    setStatus('ALL');
                    setPage(0);
                  }}
                >
                  <FiX aria-hidden /> Clear
                </button>
              )}
              <DataSourceBadge source="live" />
            </div>
          </div>
          {filteredLocally && (
            <div className="small text-muted mt-2 d-flex align-items-center gap-1">
              <FiInfo aria-hidden />
              Search and status filter run in the browser (the backend has no search API yet)
              {truncated && ` - only the latest ${MAX_FETCH_SIZE.toLocaleString()} customers are searched`}.
            </div>
          )}
        </div>

        <div className="card-body p-0">
          {error ? (
            <div className="p-3">
              <ErrorAlert error={error} title="Could not load customers" onRetry={reload} />
            </div>
          ) : loading ? (
            <LoadingSpinner label="Loading customers..." />
          ) : customers.length === 0 ? (
            filtersActive ? (
              <EmptyState
                icon={<FiSearch size={36} aria-hidden />}
                title="No matching customers"
                message="Try a different search term or status filter."
              />
            ) : (
              <EmptyState
                icon={<FiUsers size={36} aria-hidden />}
                title="No customers yet"
                message="Registered customers will be listed here."
                action={
                  canWrite && (
                    <Link to="/customers/new" className="btn btn-navy btn-sm">
                      Add the first customer
                    </Link>
                  )
                }
              />
            )
          ) : (
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0 data-table">
                <thead>
                  <tr>
                    <th scope="col">Customer</th>
                    <th scope="col" className="d-none d-md-table-cell">
                      Phone
                    </th>
                    <th scope="col" className="d-none d-lg-table-cell">
                      Date of birth
                    </th>
                    <th scope="col">Status</th>
                    <th scope="col" className="text-end">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <div className="d-flex align-items-center gap-3">
                          <span className="avatar-circle">{initials(c)}</span>
                          <div className="min-w-0">
                            <Link to={`/customers/${c.id}`} className="fw-semibold">
                              {fullName(c)}
                            </Link>
                            <div className="small text-muted text-truncate">
                              #{c.id} · {c.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="d-none d-md-table-cell">{c.phoneNumber}</td>
                      <td className="d-none d-lg-table-cell">{formatDate(c.dateOfBirth)}</td>
                      <td>
                        <StatusBadge status={c.status} />
                      </td>
                      <td className="text-end text-nowrap">
                        <button
                          type="button"
                          className="btn btn-sm btn-icon"
                          title="View"
                          aria-label={`View ${fullName(c)}`}
                          onClick={() => navigate(`/customers/${c.id}`)}
                        >
                          <FiEye />
                        </button>
                        {canWrite && (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm btn-icon"
                              title="Edit"
                              aria-label={`Edit ${fullName(c)}`}
                              onClick={() => navigate(`/customers/${c.id}/edit`)}
                            >
                              <FiEdit2 />
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-icon text-danger"
                              title="Delete"
                              aria-label={`Delete ${fullName(c)}`}
                              onClick={() => setToDelete(c)}
                            >
                              <FiTrash2 />
                            </button>
                          </>
                        )}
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
            <Pagination
              page={page}
              totalPages={totalPages}
              totalElements={totalElements}
              size={size}
              onPageChange={setPage}
            />
          </div>
        )}
      </div>

      <ConfirmDialog
        show={toDelete !== null}
        title="Delete customer"
        message={
          toDelete
            ? `Delete ${fullName(toDelete)} (#${toDelete.id})? This permanently removes the customer and cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        variant="danger"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </>
  );
}
