import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageHeader } from '../components/common/PageHeader';
import { ErrorAlert } from '../components/common/ErrorAlert';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { CustomerForm } from '../components/customers/CustomerForm';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { useCustomer } from '../hooks/useCustomer';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { ApiError } from '../services/api';
import { customerService } from '../services/customerService';
import type { CustomerRequest } from '../types/customer';
import { fullName } from '../utils/format';

export default function EditCustomer() {
  useDocumentTitle('Edit customer');
  const { id } = useParams();
  const customerId = Number(id);
  const navigate = useNavigate();
  const toast = useToast();
  const { canWrite, markReadOnly } = useAuth();
  const { customer, loading, error: loadError, reload } = useCustomer(Number.isFinite(customerId) ? customerId : null);
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<ApiError | null>(null);

  const handleSubmit = async (values: CustomerRequest) => {
    setSubmitting(true);
    setSaveError(null);
    try {
      const updated = await customerService.update(customerId, values);
      toast.success(`Customer ${fullName(updated)} was updated.`);
      navigate(`/customers/${updated.id}`);
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(-1, 'Could not update the customer');
      if (err.status === 403) markReadOnly();
      setSaveError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const crumbs = [
    { label: 'Dashboard', to: '/' },
    { label: 'Customers', to: '/customers' },
    ...(customer ? [{ label: fullName(customer), to: `/customers/${customer.id}` }] : []),
    { label: 'Edit' },
  ];

  return (
    <>
      <PageHeader
        title={customer ? `Edit ${fullName(customer)}` : 'Edit customer'}
        subtitle="Update all customer details (the backend performs a full update)."
        breadcrumbs={crumbs}
      />
      <div className="card form-card">
        <div className="card-body p-4">
          {loading ? (
            <LoadingSpinner label="Loading customer..." />
          ) : loadError || !customer ? (
            <ErrorAlert
              error={loadError ?? 'Customer not found'}
              title="Could not load customer"
              onRetry={loadError?.status === 404 ? undefined : reload}
            />
          ) : (
            <>
              {!canWrite && (
                <ErrorAlert title="Read-only access" error="Your account can view customers but cannot edit them." />
              )}
              {saveError && <ErrorAlert error={saveError} title="Changes were not saved" />}
              <CustomerForm
                key={customer.id}
                initialValues={{
                  firstName: customer.firstName,
                  lastName: customer.lastName,
                  email: customer.email,
                  phoneNumber: customer.phoneNumber,
                  dateOfBirth: customer.dateOfBirth,
                  address: customer.address ?? '',
                  status: customer.status,
                }}
                submitLabel="Save changes"
                cancelTo={`/customers/${customer.id}`}
                submitting={submitting}
                disabled={!canWrite}
                serverErrors={saveError?.fieldErrors}
                onSubmit={handleSubmit}
              />
            </>
          )}
        </div>
      </div>
    </>
  );
}
