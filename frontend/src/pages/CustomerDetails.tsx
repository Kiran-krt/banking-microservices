import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FiArrowLeft, FiCalendar, FiEdit2, FiHash, FiMail, FiMapPin, FiPhone, FiTrash2 } from 'react-icons/fi';
import { PageHeader } from '../components/common/PageHeader';
import { ErrorAlert } from '../components/common/ErrorAlert';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { StatusBadge } from '../components/common/StatusBadge';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { DataSourceBadge } from '../components/common/DataSourceBadge';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { useCustomer } from '../hooks/useCustomer';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { ApiError } from '../services/api';
import { customerService } from '../services/customerService';
import { accountService } from '../services/accountService';
import { CustomerAccounts } from '../components/accounts/CustomerAccounts';
import { formatDate, formatDateTime, fullName, initials } from '../utils/format';

export default function CustomerDetails() {
  useDocumentTitle('Customer details');
  const { id } = useParams();
  const customerId = Number(id);
  const navigate = useNavigate();
  const toast = useToast();
  const { canWrite, markReadOnly } = useAuth();
  const { customer, loading, error, reload } = useCustomer(Number.isFinite(customerId) ? customerId : null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (!customer) return;
    setDeleting(true);
    try {
      // Safety check in the UI: do not delete a customer who still owns open accounts.
      const owned = await accountService.listForCustomer(customer.id);
      const open = owned.content.filter((a) => a.status !== 'CLOSED').length;
      if (open > 0) {
        toast.error(`${fullName(customer)} still has ${open} open account(s). Close them before deleting the customer.`);
        setConfirmDelete(false);
        return;
      }
      await customerService.remove(customer.id);
      toast.success(`Customer ${fullName(customer)} was deleted.`);
      navigate('/customers', { replace: true });
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(-1, 'Delete failed');
      if (err.status === 403) markReadOnly();
      toast.error(err.message);
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading customer..." />;

  if (error || !customer) {
    return (
      <>
        <PageHeader
          title="Customer details"
          breadcrumbs={[{ label: 'Dashboard', to: '/' }, { label: 'Customers', to: '/customers' }, { label: 'Details' }]}
        />
        <ErrorAlert
          error={error ?? 'Customer not found'}
          title="Could not load customer"
          onRetry={error?.status === 404 ? undefined : reload}
        />
        <Link to="/customers" className="btn btn-outline-secondary d-inline-flex align-items-center gap-2">
          <FiArrowLeft aria-hidden /> Back to customers
        </Link>
      </>
    );
  }

  const rows = [
    { icon: <FiHash />, label: 'Customer ID', value: `#${customer.id}` },
    { icon: <FiMail />, label: 'Email', value: customer.email },
    { icon: <FiPhone />, label: 'Phone number', value: customer.phoneNumber },
    { icon: <FiCalendar />, label: 'Date of birth', value: formatDate(customer.dateOfBirth) },
    { icon: <FiMapPin />, label: 'Address', value: customer.address ?? 'Not provided' },
  ];

  return (
    <>
      <PageHeader
        title={fullName(customer)}
        breadcrumbs={[
          { label: 'Dashboard', to: '/' },
          { label: 'Customers', to: '/customers' },
          { label: fullName(customer) },
        ]}
        actions={
          canWrite && (
            <>
              <Link to={`/customers/${customer.id}/edit`} className="btn btn-navy d-flex align-items-center gap-2">
                <FiEdit2 aria-hidden /> Edit
              </Link>
              <button
                type="button"
                className="btn btn-outline-danger d-flex align-items-center gap-2"
                onClick={() => setConfirmDelete(true)}
              >
                <FiTrash2 aria-hidden /> Delete
              </button>
            </>
          )
        }
      />

      <div className="row g-3">
        <div className="col-lg-4">
          <div className="card h-100 text-center">
            <div className="card-body py-4">
              <span className="avatar-circle avatar-xl mb-3">{initials(customer)}</span>
              <h2 className="h5 fw-bold mb-1">{fullName(customer)}</h2>
              <div className="text-muted small mb-3">{customer.email}</div>
              <StatusBadge status={customer.status} />
            </div>
            <div className="card-footer bg-white small text-muted text-start">
              <div>
                <strong>Registered:</strong> {formatDateTime(customer.createdAt)}
              </div>
              <div>
                <strong>Last updated:</strong> {formatDateTime(customer.updatedAt)}
              </div>
            </div>
          </div>
        </div>
        <div className="col-lg-8">
          <div className="card h-100">
            <div className="card-header d-flex justify-content-between align-items-center">
              <h2 className="h6 mb-0 fw-semibold">Customer information</h2>
              <DataSourceBadge source="live" />
            </div>
            <ul className="list-group list-group-flush">
              {rows.map((row) => (
                <li key={row.label} className="list-group-item d-flex gap-3 py-3">
                  <span className="detail-icon" aria-hidden>
                    {row.icon}
                  </span>
                  <div>
                    <div className="small text-muted">{row.label}</div>
                    <div className="fw-semibold text-break">{row.value}</div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <CustomerAccounts customerId={customer.id} customerActive={customer.status === 'ACTIVE'} canWrite={canWrite} />

      <ConfirmDialog
        show={confirmDelete}
        title="Delete customer"
        message={`Delete ${fullName(customer)} (#${customer.id})? This permanently removes the customer and cannot be undone.`}
        confirmLabel="Delete"
        variant="danger"
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
