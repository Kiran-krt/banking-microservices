import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { FiSave } from 'react-icons/fi';
import { CUSTOMER_STATUSES, EMPTY_CUSTOMER, type CustomerRequest, type CustomerStatus } from '../../types/customer';
import { hasErrors, LIMITS, todayIso, validateCustomer, type CustomerFormErrors } from '../../utils/validation';

interface CustomerFormProps {
  initialValues?: CustomerRequest;
  submitLabel: string;
  cancelTo: string;
  submitting: boolean;
  /** Field errors returned by the backend (ErrorResponse.fieldErrors) */
  serverErrors?: Record<string, string>;
  disabled?: boolean;
  onSubmit: (values: CustomerRequest) => void;
}

type Field = keyof CustomerRequest;

/** Create / edit form whose fields and rules match dto/CustomerRequest.java. */
export function CustomerForm({
  initialValues = EMPTY_CUSTOMER,
  submitLabel,
  cancelTo,
  submitting,
  serverErrors = {},
  disabled = false,
  onSubmit,
}: CustomerFormProps) {
  const [values, setValues] = useState<CustomerRequest>(initialValues);
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);

  const clientErrors: CustomerFormErrors = validateCustomer(values);
  const errorFor = (field: Field): string | undefined =>
    (touched[field] || submitted ? clientErrors[field] : undefined) ?? serverErrors[field];

  const handleChange = (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: name === 'status' ? (value as CustomerStatus) : value }));
  };

  const handleBlur = (event: { target: { name: string } }) => {
    setTouched((current) => ({ ...current, [event.target.name]: true }));
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (hasErrors(clientErrors)) return;
    onSubmit(values);
  };

  const inputProps = (field: Field) => {
    const error = errorFor(field);
    return {
      id: field,
      name: field,
      value: (values[field] as string | null | undefined) ?? '',
      onChange: handleChange,
      onBlur: handleBlur,
      disabled: disabled || submitting,
      className: `form-control ${error ? 'is-invalid' : ''}`,
      'aria-invalid': error ? true : undefined,
      'aria-describedby': error ? `${field}-error` : undefined,
    };
  };

  const feedback = (field: Field) => {
    const error = errorFor(field);
    return error ? (
      <div className="invalid-feedback" id={`${field}-error`}>
        {error}
      </div>
    ) : null;
  };

  return (
    <form noValidate onSubmit={handleSubmit} aria-label="Customer form">
      <div className="row g-3">
        <div className="col-md-6">
          <label htmlFor="firstName" className="form-label">
            First name <span className="text-danger">*</span>
          </label>
          <input type="text" maxLength={LIMITS.name} autoComplete="given-name" {...inputProps('firstName')} />
          {feedback('firstName')}
        </div>
        <div className="col-md-6">
          <label htmlFor="lastName" className="form-label">
            Last name <span className="text-danger">*</span>
          </label>
          <input type="text" maxLength={LIMITS.name} autoComplete="family-name" {...inputProps('lastName')} />
          {feedback('lastName')}
        </div>
        <div className="col-md-6">
          <label htmlFor="email" className="form-label">
            Email <span className="text-danger">*</span>
          </label>
          <input type="email" maxLength={LIMITS.email} autoComplete="email" {...inputProps('email')} />
          {feedback('email')}
        </div>
        <div className="col-md-6">
          <label htmlFor="phoneNumber" className="form-label">
            Phone number <span className="text-danger">*</span>
          </label>
          <input type="tel" placeholder="+919876543210" autoComplete="tel" {...inputProps('phoneNumber')} />
          {feedback('phoneNumber') ?? <div className="form-text">10-15 digits, optional leading +</div>}
        </div>
        <div className="col-md-6">
          <label htmlFor="dateOfBirth" className="form-label">
            Date of birth <span className="text-danger">*</span>
          </label>
          <input type="date" max={todayIso()} autoComplete="bday" {...inputProps('dateOfBirth')} />
          {feedback('dateOfBirth')}
        </div>
        <div className="col-md-6">
          <label htmlFor="status" className="form-label">
            Status
          </label>
          <select
            id="status"
            name="status"
            className="form-select"
            value={values.status ?? 'ACTIVE'}
            onChange={handleChange}
            disabled={disabled || submitting}
          >
            {CUSTOMER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status.charAt(0) + status.slice(1).toLowerCase()}
              </option>
            ))}
          </select>
        </div>
        <div className="col-12">
          <label htmlFor="address" className="form-label">
            Address
          </label>
          <textarea rows={3} maxLength={LIMITS.address} autoComplete="street-address" {...inputProps('address')} />
          {feedback('address') ?? (
            <div className="form-text">
              Optional, {(values.address ?? '').length}/{LIMITS.address} characters
            </div>
          )}
        </div>
      </div>

      <div className="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
        <Link to={cancelTo} className={`btn btn-outline-secondary ${submitting ? 'disabled' : ''}`}>
          Cancel
        </Link>
        <button type="submit" className="btn btn-navy d-flex align-items-center gap-2" disabled={disabled || submitting}>
          {submitting ? <span className="spinner-border spinner-border-sm" aria-hidden /> : <FiSave aria-hidden />}
          {submitting ? 'Saving...' : submitLabel}
        </button>
      </div>
    </form>
  );
}
