import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../components/common/PageHeader';
import { ErrorAlert } from '../components/common/ErrorAlert';
import { CustomerForm } from '../components/customers/CustomerForm';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { ApiError } from '../services/api';
import { customerService } from '../services/customerService';
import type { CustomerRequest } from '../types/customer';
import { fullName } from '../utils/format';

export default function AddCustomer() {
  useDocumentTitle('Add customer');
  const navigate = useNavigate();
  const toast = useToast();
  const { canWrite, markReadOnly } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const handleSubmit = async (values: CustomerRequest) => {
    setSubmitting(true);
    setError(null);
    try {
      const created = await customerService.create(values);
      toast.success(`Customer ${fullName(created)} was registered.`);
      navigate(`/customers/${created.id}`);
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(-1, 'Could not register the customer');
      if (err.status === 403) markReadOnly();
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Add customer"
        subtitle="Register a new bank customer. Fields marked * are required."
        breadcrumbs={[{ label: 'Dashboard', to: '/' }, { label: 'Customers', to: '/customers' }, { label: 'Add' }]}
      />
      <div className="card form-card">
        <div className="card-body p-4">
          {!canWrite && (
            <ErrorAlert title="Read-only access" error="Your account can view customers but cannot register them." />
          )}
          {error && <ErrorAlert error={error} title="Customer was not saved" />}
          <CustomerForm
            submitLabel="Register customer"
            cancelTo="/customers"
            submitting={submitting}
            disabled={!canWrite}
            serverErrors={error?.fieldErrors}
            onSubmit={handleSubmit}
          />
        </div>
      </div>
    </>
  );
}
